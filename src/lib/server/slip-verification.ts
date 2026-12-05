import "server-only";

import { writeAuditLog } from "./audit-log";
import type { ImageMimeType } from "./private-uploads";
import { storeBookingSlip } from "./slip-storage";
import { resolveSlipOkConfig } from "./slipok-config";
import { createSupabaseAdminClient } from "./supabase-admin";
import { resolveTelegramConfig } from "./telegram-config";
import { verifySlip } from "../slipok";
import { sendTelegramPhoto } from "../telegram";

export type VerifySlipSource = "web" | "line";

export type VerifyBookingSlipResult =
  | {
      status: "verified" | "underpaid";
      slipAmount: number;
      requiredAmount: number;
      transactionId: string;
      message: string;
    }
  | {
      status: "duplicate";
      transactionId: string;
      message: string;
    }
  | {
      status: "rejected" | "incomplete" | "not_configured";
      message: string;
    };

async function notifyOwnerWithSlip(
  imageBuffer: Buffer,
  mimeType: ImageMimeType,
  bookingCode: string,
  statusLine: string,
  source: VerifySlipSource,
): Promise<void> {
  const telegramConfig = resolveTelegramConfig();
  if (!telegramConfig) {
    console.warn("[TELEGRAM_NOT_CONFIGURED_FOR_SLIP]");
    return;
  }

  const sourceLabel = source === "line" ? "LINE แชท" : "หน้าเว็บ";
  const caption = `🧾 <b>มีสลิปมัดจำเข้ามา (${sourceLabel})</b>\n🆔 <code>${bookingCode}</code>\n${statusLine}`;
  const deliveries = await sendTelegramPhoto(
    telegramConfig.token,
    telegramConfig.chatIds,
    imageBuffer,
    mimeType,
    caption,
  );

  if (deliveries.some((delivery) => !delivery.ok)) {
    console.error("[SLIP_TELEGRAM_DELIVERY_FAILED]");
  }
}

export async function verifyAndRecordBookingSlip(params: {
  bookingId: string;
  bookingCode: string;
  depositRequired: number;
  imageBuffer: Buffer;
  mimeType: ImageMimeType;
  source: VerifySlipSource;
  request?: Request;
}): Promise<VerifyBookingSlipResult> {
  const { bookingId, bookingCode, depositRequired, imageBuffer, mimeType, source, request } = params;

  const slipOkConfig = resolveSlipOkConfig();
  if (!slipOkConfig) {
    console.error("[SLIPOK_NOT_CONFIGURED]");
    return {
      status: "not_configured",
      message: "ระบบตรวจสลิปยังไม่พร้อม กรุณาติดต่อร้าน",
    };
  }

  const supabase = createSupabaseAdminClient();
  await storeBookingSlip(bookingId, imageBuffer, mimeType);

  const result = await verifySlip(
    imageBuffer,
    slipOkConfig.branchId,
    slipOkConfig.apiKey,
    mimeType,
  );

  if (!result.success || !result.data) {
    console.warn("[SLIPOK_VERIFICATION_REJECTED]", result.message);
    await notifyOwnerWithSlip(
      imageBuffer,
      mimeType,
      bookingCode,
      "⚠️ SlipOK ตรวจไม่ผ่าน — กรุณาตรวจสลิปด้วยตนเอง",
      source,
    );
    await writeAuditLog({
      action: "payment.slip.rejected",
      actorType: "customer",
      entityType: "booking",
      entityId: bookingId,
      metadata: { bookingCode, reason: "provider_rejected", source },
      request,
    });
    return {
      status: "rejected",
      message: "ตรวจสอบสลิปไม่สำเร็จ กรุณาตรวจสอบภาพแล้วลองใหม่",
    };
  }

  const transactionId = result.data.transRef.trim();
  if (!transactionId) {
    console.error("[SLIPOK_MISSING_TRANSACTION_ID]");
    await notifyOwnerWithSlip(
      imageBuffer,
      mimeType,
      bookingCode,
      "⚠️ ข้อมูลจาก SlipOK ไม่สมบูรณ์ — กรุณาตรวจด้วยตนเอง",
      source,
    );
    return {
      status: "incomplete",
      message: "ข้อมูลสลิปไม่สมบูรณ์ กรุณาติดต่อร้าน",
    };
  }

  const { data: existingPayment, error: duplicateCheckError } = await supabase
    .from("payments")
    .select("id")
    .eq("transaction_id", transactionId)
    .limit(1)
    .maybeSingle();

  if (duplicateCheckError) {
    throw new Error(`Could not check duplicate slip: ${duplicateCheckError.message}`);
  }

  if (existingPayment) {
    await notifyOwnerWithSlip(
      imageBuffer,
      mimeType,
      bookingCode,
      "⚠️ สลิปซ้ำ — เคยใช้ยืนยันการชำระเงินแล้ว",
      source,
    );
    await writeAuditLog({
      action: "payment.slip.duplicate",
      actorType: "customer",
      entityType: "booking",
      entityId: bookingId,
      metadata: { bookingCode, transactionId, source },
      request,
    });
    return {
      status: "duplicate",
      transactionId,
      message: "สลิปนี้ถูกใช้ยืนยันการชำระเงินแล้ว",
    };
  }

  const requiredAmount = Number(depositRequired) || 0;
  const slipAmount = result.data.amount;
  const isAmountOk = requiredAmount > 0 && slipAmount >= requiredAmount;

  const { error: paymentError } = await supabase.from("payments").insert([
    {
      booking_id: bookingId,
      amount: slipAmount,
      payment_type: "deposit",
      payment_status: isAmountOk ? "verified" : "pending",
      slip_verified: isAmountOk,
      transaction_id: transactionId,
      bank_info: {
        sendingBank: result.data.sendingBank,
        receivingBank: result.data.receivingBank,
        sender: result.data.sender,
      },
    },
  ]);

  if (paymentError) {
    throw new Error(`Could not record payment: ${paymentError.message}`);
  }

  if (isAmountOk) {
    const { error: bookingUpdateError } = await supabase
      .from("bookings")
      .update({
        deposit_paid: true,
        deposit: slipAmount,
        payment_method: "promptpay",
      })
      .eq("id", bookingId)
      .eq("deposit_paid", false);

    if (bookingUpdateError) {
      throw new Error(`Could not update booking payment: ${bookingUpdateError.message}`);
    }

    const { error: transactionError } = await supabase.from("transactions").insert([
      {
        type: "income",
        amount: slipAmount,
        category: "มัดจำ (ลูกค้าจองเอง)",
        booking_id: bookingId,
      },
    ]);

    if (transactionError) {
      throw new Error(`Could not record transaction: ${transactionError.message}`);
    }
  }

  await notifyOwnerWithSlip(
    imageBuffer,
    mimeType,
    bookingCode,
    isAmountOk
      ? `✅ SlipOK ยืนยันแล้ว — ฿${slipAmount.toLocaleString()}`
      : `⚠️ ยอดไม่ครบ — โอน ฿${slipAmount.toLocaleString()} / ต้อง ฿${requiredAmount.toLocaleString()}`,
    source,
  );

  await writeAuditLog({
    action: isAmountOk ? "payment.deposit.verified" : "payment.deposit.underpaid",
    actorType: "customer",
    entityType: "booking",
    entityId: bookingId,
    afterData: {
      depositPaid: isAmountOk,
      amount: slipAmount,
    },
    metadata: {
      bookingCode,
      requiredAmount,
      transactionId,
      source,
    },
    request,
  });

  return {
    status: isAmountOk ? "verified" : "underpaid",
    slipAmount,
    requiredAmount,
    transactionId,
    message: isAmountOk
      ? "✅ ชำระมัดจำเรียบร้อยแล้ว"
      : `ยอดเงินไม่ครบ (โอน ฿${slipAmount} แต่ต้อง ฿${requiredAmount})`,
  };
}
