import { NextRequest, NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { LineClient } from "@/lib/line-client";
import { getOrCreateChatUser, saveChatMessage } from "@/lib/chat-service";
import { detectLineImageMime, storeLineImage } from "@/lib/server/line-image-storage";
import { rememberLineReplyToken } from "@/lib/server/line-reply-cache";
import { detectSlipQrCode } from "@/lib/server/qr-detector";
import { verifyAndRecordBookingSlip } from "@/lib/server/slip-verification";
import { createSupabaseAdminClient } from "@/lib/server/supabase-admin";
import { resolveTelegramConfig } from "@/lib/server/telegram-config";
import { sendTelegramPhoto } from "@/lib/telegram";

const MAX_LINE_IMAGE_BYTES = 10 * 1024 * 1024;

type LineWebhookEvent = {
  type?: string;
  replyToken?: string;
  source?: { userId?: string };
  message?: { id?: string; type?: string; text?: string };
};

function hasValidLineSignature(rawBody: string, signature: string | null) {
  const channelSecret = process.env.LINE_CHANNEL_SECRET;
  if (!channelSecret || !signature) return false;
  const expected = Buffer.from(createHmac("sha256", channelSecret).update(rawBody).digest("base64"));
  const received = Buffer.from(signature);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

async function deliverText(line: LineClient, userId: string, replyToken: string | undefined, text: string) {
  const replied = replyToken ? await line.replyMessage(replyToken, text) : false;
  if (!replied && !await line.pushMessage(userId, text)) throw new Error("LINE delivery failed");
}

async function findLatestUnpaidBookingForLineUser(
  db: SupabaseClient,
  lineUserId: string,
): Promise<{ id: string; bookingCode: string; depositRequired: number; customerName: string } | null> {
  const { data: account } = await db
    .from("line_accounts")
    .select("customer_id")
    .eq("line_user_id", lineUserId)
    .maybeSingle();

  let customerId = account?.customer_id || null;
  if (!customerId) {
    const { data: customer } = await db
      .from("customers")
      .select("id")
      .eq("line_id", lineUserId)
      .maybeSingle();
    customerId = customer?.id || null;
  }

  if (!customerId) return null;

  const { data: booking } = await db
    .from("bookings")
    .select("id, booking_code, deposit_required, customers(name)")
    .eq("customer_id", customerId)
    .eq("deposit_paid", false)
    .neq("status", "cancelled")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!booking?.id || !booking.booking_code) return null;

  const customerObj = Array.isArray(booking.customers) ? booking.customers[0] : booking.customers;
  return {
    id: booking.id,
    bookingCode: booking.booking_code,
    depositRequired: Number(booking.deposit_required) || 0,
    customerName: customerObj?.name || "",
  };
}

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    if (!hasValidLineSignature(rawBody, req.headers.get("x-line-signature"))) {
      return NextResponse.json({ error: "Invalid LINE signature" }, { status: 401 });
    }

    let body: { events?: LineWebhookEvent[] };
    try { body = JSON.parse(rawBody); } catch {
      return NextResponse.json({ error: "Invalid LINE payload" }, { status: 400 });
    }
    if (!Array.isArray(body.events)) return NextResponse.json({ message: "OK" });

    const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
    if (!token) return NextResponse.json({ message: "OK" });
    const line = new LineClient(token);
    const supabase = createSupabaseAdminClient();

    for (const event of body.events) {
      const userId = event.source?.userId;
      if (!userId || event.type !== "message") continue;
      const profile = await line.getProfile(userId).catch(() => null);
      const chatUserId = await getOrCreateChatUser("line", userId, profile?.displayName, profile?.pictureUrl);
      if (!chatUserId) continue;

      if (event.message?.type === "text") {
        const text = event.message.text?.trim();
        if (!text) continue;
        await saveChatMessage(chatUserId, "inbound", text);
        if (event.replyToken) rememberLineReplyToken(chatUserId, event.replyToken);

        const bookingCode = text.match(/BKG-([A-Z0-9]{4})/i)?.[0]?.toUpperCase();
        if (bookingCode) {
          await handleBookingLink(line, supabase, userId, chatUserId, event.replyToken, bookingCode);
          continue;
        }
      }

      if (event.message?.type === "image" && event.message.id) {
        if (event.replyToken) rememberLineReplyToken(chatUserId, event.replyToken);
        const imageBuffer = await line.getMessageContent(event.message.id);
        if (!imageBuffer || imageBuffer.byteLength > MAX_LINE_IMAGE_BYTES) continue;

        const mimeType = detectLineImageMime(imageBuffer);
        const stored = await storeLineImage(chatUserId, imageBuffer, mimeType);
        const qrText = detectSlipQrCode(imageBuffer, mimeType);
        const unpaidBooking = qrText
          ? await findLatestUnpaidBookingForLineUser(supabase, userId)
          : null;

        if (qrText && unpaidBooking) {
          await saveChatMessage(
            chatUserId,
            "inbound",
            `สลิปโอนเงิน (${unpaidBooking.bookingCode})`,
            "image",
            stored.url,
          );

          const result = await verifyAndRecordBookingSlip({
            bookingId: unpaidBooking.id,
            bookingCode: unpaidBooking.bookingCode,
            depositRequired: unpaidBooking.depositRequired,
            imageBuffer,
            mimeType,
            source: "line",
            request: req,
          });

          const customerName = unpaidBooking.customerName || profile?.displayName || "ลูกค้า";
          let replyText = "";

          if (result.status === "verified") {
            replyText =
              `ได้รับยอดมัดจำเรียบร้อยแล้วค่ะ คุณ${customerName} ✅\n\n` +
              `📌 รหัสคิว: ${unpaidBooking.bookingCode}\n` +
              `💰 ยอดโอน: ฿${result.slipAmount.toLocaleString()}\n\n` +
              `ยืนยันคิวให้เรียบร้อยแล้วนะคะ 💕\n` +
              `สามารถส่งรูปลายเล็บที่ต้องการทำเพิ่มเติมในแชทนี้ได้เลยค่ะ 💅✨`;
          } else if (result.status === "underpaid") {
            replyText =
              `ได้รับสลิปของคิว ${unpaidBooking.bookingCode} แล้วค่ะ 🙏\n\n` +
              `แต่ยอดโอน (฿${result.slipAmount.toLocaleString()}) ยังไม่ครบตามยอดมัดจำที่กำหนด (฿${result.requiredAmount.toLocaleString()}) ค่ะ\n` +
              `รบกวนโอนส่วนต่างเพิ่มเติม หรือรอแอดมินตรวจสอบสักครู่นะคะ 💕`;
          } else if (result.status === "duplicate") {
            replyText =
              `สลิปนี้เคยถูกใช้ยืนยันการชำระเงินไปแล้วค่ะ 🙏\n` +
              `รบกวนตรวจสอบและส่งสลิปโอนเงินรายการใหม่อีกครั้งนะคะ (คิว ${unpaidBooking.bookingCode})`;
          } else {
            replyText =
              `ได้รับรูปสลิปของคิว ${unpaidBooking.bookingCode} เรียบร้อยแล้วค่ะ 🙏\n\n` +
              `แต่ระบบไม่สามารถอ่าน QR Code บนสลิปอัตโนมัติได้ เดี๋ยวแอดมินจะรีบตรวจสอบและยืนยันคิวกลับให้สักครู่นะคะ 💕`;
          }

          await deliverText(line, userId, event.replyToken, replyText);
          await saveChatMessage(chatUserId, "outbound", replyText);
          continue;
        }

        await saveChatMessage(
          chatUserId,
          "inbound",
          qrText ? "สลิปโอนเงินจากลูกค้า" : "รูปอ้างอิงจากลูกค้า",
          "image",
          stored.url,
        );
        await notifyReferenceImage(
          supabase,
          userId,
          profile?.displayName || "ลูกค้า LINE",
          imageBuffer,
          mimeType,
        );

        if (qrText) {
          const promptReply =
            `ได้รับรูปสลิปของคุณแล้วค่ะ 💕\n` +
            `หากต้องการให้ระบบยืนยันคิวอัตโนมัติ รบกวนพิมพ์รหัสการจอง (เช่น BKG-XXXX) ส่งเข้ามาในแชทนี้ หรือรอแอดมินตรวจสอบให้สักครู่นะคะ 💅✨`;
          await deliverText(line, userId, event.replyToken, promptReply);
          await saveChatMessage(chatUserId, "outbound", promptReply);
        }
      }
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[LINE_WEBHOOK_ERROR]", error);
    return NextResponse.json({ message: "OK" });
  }
}

async function notifyReferenceImage(
  db: SupabaseClient,
  lineUserId: string,
  displayName: string,
  imageBuffer: Buffer,
  mimeType: "image/jpeg" | "image/png" | "image/webp",
) {
  const telegram = resolveTelegramConfig();
  if (!telegram) return;

  const { data: account } = await db.from("line_accounts").select("customer_id")
    .eq("line_user_id", lineUserId).maybeSingle();
  const { data: booking } = account?.customer_id
    ? await db.from("bookings").select("booking_code")
        .eq("customer_id", account.customer_id)
        .order("created_at", { ascending: false }).limit(1).maybeSingle()
    : { data: null };
  const caption = `🖼️ <b>ลูกค้าส่งรูปเข้ามาใหม่</b>\nลูกค้า: ${escapeHtml(displayName)}`
    + `\nคิว: ${escapeHtml(booking?.booking_code || "ยังไม่พบคิวที่เชื่อม")}`
    + "\n\nเปิดหน้า Admin → แชท เพื่อดูและตอบลูกค้า";
  const deliveries = await sendTelegramPhoto(
    telegram.token, telegram.chatIds, imageBuffer, mimeType, caption,
  );
  if (deliveries.some((delivery) => !delivery.ok)) {
    console.error("[LINE_IMAGE_TELEGRAM_FAILED]");
  }
}

async function handleBookingLink(
  line: LineClient,
  db: SupabaseClient,
  userId: string,
  chatUserId: string,
  replyToken: string | undefined,
  bookingCode: string,
) {
  const { data: booking } = await db
    .from("bookings")
    .select("id, customer_id, deposit_paid, deposit_required, customers(name)")
    .eq("booking_code", bookingCode)
    .maybeSingle();

  if (!booking) {
    const message =
      `ขออภัยค่ะ ไม่พบรหัสการจอง ${bookingCode} ในระบบ 🙏\n` +
      `รบกวนตรวจสอบรหัสอีกครั้ง หรือแจ้งชื่อและเบอร์โทรให้แอดมินช่วยเช็คได้เลยนะคะ 💕`;
    await deliverText(line, userId, replyToken, message);
    await saveChatMessage(chatUserId, "outbound", message);
    return;
  }

  const profile = await line.getProfile(userId).catch(() => null);
  await db.from("line_accounts").upsert({
    line_user_id: userId, customer_id: booking.customer_id,
    display_name: profile?.displayName || "ลูกค้า", picture_url: profile?.pictureUrl || null,
    linked_at: new Date().toISOString(),
  }, { onConflict: "line_user_id" });
  await db.from("customers").update({ line_id: userId }).eq("id", booking.customer_id);
  await db.from("bookings").update({ has_line_linked: true }).eq("id", booking.id);

  const customer = Array.isArray(booking.customers) ? booking.customers[0] : booking.customers;
  const customerName = customer?.name || profile?.displayName || "ลูกค้า";

  const depositRequired = Number(booking.deposit_required) || 0;
  const depositText = depositRequired > 0 ? ` (฿${depositRequired.toLocaleString()})` : "";

  const message = booking.deposit_paid
    ? `สวัสดีค่ะ คุณ${customerName} 💅✨\n\nเชื่อมบัญชี LINE กับคิว ${bookingCode} เรียบร้อยแล้วค่ะ (ชำระมัดจำแล้ว ✅)\nหากมีแบบเล็บหรือเรฟที่อยากทำ ส่งรูปเข้ามาในแชทนี้ให้ช่างดูได้เลยนะคะ 💕`
    : `สวัสดีค่ะ คุณ${customerName} 💅✨\n\nเชื่อมบัญชี LINE กับคิว ${bookingCode} เรียบร้อยแล้วค่ะ\nสามารถส่งรูปสลิปโอนเงินมัดจำ${depositText} เข้ามาในแชทนี้ได้เลยนะคะ ระบบจะตรวจสอบและยืนยันคิวให้อัตโนมัติทันทีค่ะ 💕`;

  await deliverText(line, userId, replyToken, message);
  await saveChatMessage(chatUserId, "outbound", message);
}
