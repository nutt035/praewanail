import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { ImageMimeType } from "@/lib/server/private-uploads";
import { hasSameOrigin, takeRateLimit } from "@/lib/server/request-security";
import { verifyAndRecordBookingSlip } from "@/lib/server/slip-verification";
import { createSupabaseAdminClient } from "@/lib/server/supabase-admin";

const MAX_SLIP_BYTES = 10 * 1024 * 1024;
type AllowedMimeType = ImageMimeType;

const bookingCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^BKG-[A-Z0-9]{4,8}$/);

function errorResponse(message: string, status: number) {
  return NextResponse.json({ success: false, verified: false, error: message }, { status });
}

function detectImageMimeType(buffer: Buffer): AllowedMimeType | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }

  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    return "image/png";
  }

  if (
    buffer.length >= 12
    && buffer.subarray(0, 4).toString("ascii") === "RIFF"
    && buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }

  return null;
}

/** POST: verify a customer's deposit slip for an existing booking. */
export async function POST(req: NextRequest) {
  try {
    if (!hasSameOrigin(req)) {
      console.warn("[PAYMENT_VERIFY_403_ORIGIN]", {
        origin: req.headers.get("origin"),
        referer: req.headers.get("referer"),
        secFetchSite: req.headers.get("sec-fetch-site"),
        host: req.headers.get("host"),
        forwardedHost: req.headers.get("x-forwarded-host"),
      });
      return errorResponse("คำขอมาจากเว็บไซต์ที่ไม่ได้รับอนุญาต", 403);
    }

    const rateLimit = takeRateLimit(req, "payment-slip", 8, 10 * 60 * 1000);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, verified: false, error: "ส่งสลิปบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่" },
        { status: 429, headers: { "Retry-After": String(rateLimit.retryAfterSeconds) } },
      );
    }

    const supabase = createSupabaseAdminClient();
    let formData: FormData;
    try {
      formData = await req.formData();
    } catch {
      return errorResponse("รูปแบบคำขอไม่ถูกต้อง", 400);
    }

    const slip = formData.get("slip");
    const parsedBookingCode = bookingCodeSchema.safeParse(formData.get("bookingCode"));

    if (!(slip instanceof File) || !parsedBookingCode.success) {
      return errorResponse("กรุณาแนบสลิปและตรวจสอบรหัสการจอง", 400);
    }

    if (slip.size === 0 || slip.size > MAX_SLIP_BYTES) {
      return errorResponse("ไฟล์สลิปต้องมีขนาดไม่เกิน 10 MB", 400);
    }

    const bookingCode = parsedBookingCode.data;
    const { data: booking, error: bookingError } = await supabase
      .from("bookings")
      .select("id, deposit_required, deposit_paid")
      .eq("booking_code", bookingCode)
      .single();

    if (bookingError || !booking) {
      return errorResponse("ไม่พบรหัสการจอง", 404);
    }

    if (booking.deposit_paid) {
      return errorResponse("การจองนี้ชำระมัดจำแล้ว", 409);
    }

    const imageBuffer = Buffer.from(await slip.arrayBuffer());
    const mimeType = detectImageMimeType(imageBuffer);
    if (!mimeType) {
      console.warn("[PAYMENT_VERIFY_400_UNSUPPORTED_IMAGE]", {
        bookingCode,
        declaredType: slip.type,
        size: slip.size,
      });
      return errorResponse("รองรับเฉพาะไฟล์รูปภาพ JPG, PNG หรือ WebP (หากใช้ iPhone กรุณาแคปหน้าจอสลิปแล้วอัปโหลดอีกครั้ง)", 400);
    }

    const result = await verifyAndRecordBookingSlip({
      bookingId: booking.id,
      bookingCode,
      depositRequired: Number(booking.deposit_required) || 0,
      imageBuffer,
      mimeType,
      source: "web",
      request: req,
    });

    if (result.status !== "verified" && result.status !== "underpaid") {
      const statusCode =
        result.status === "not_configured" ? 503
        : result.status === "incomplete" ? 502
        : result.status === "duplicate" ? 409
        : 400;
      return errorResponse(result.message, statusCode);
    }

    return NextResponse.json({
      success: true,
      verified: result.status === "verified",
      slipAmount: result.slipAmount,
      required: result.requiredAmount,
      message: result.message,
    });
  } catch (error: unknown) {
    console.error("[PAYMENT_VERIFY_ERROR]", error);
    return errorResponse("เกิดข้อผิดพลาด กรุณาลองใหม่ภายหลัง", 500);
  }
}
