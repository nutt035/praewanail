import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { ImageMimeType } from "@/lib/server/private-uploads";
import { hasSameOrigin, takeRateLimit } from "@/lib/server/request-security";
import { verifyAndRecordBookingSlip } from "@/lib/server/slip-verification";
import { createSupabaseAdminClient } from "@/lib/server/supabase-admin";

const MAX_SLIP_BYTES = 8 * 1024 * 1024;
const allowedMimeTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
type AllowedMimeType = ImageMimeType;

const bookingCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^BKG-[A-HJ-NP-Z2-9]{4}$/);

function errorResponse(message: string, status: number) {
  return NextResponse.json({ success: false, verified: false, error: message }, { status });
}

function hasExpectedImageSignature(buffer: Buffer, mimeType: AllowedMimeType): boolean {
  if (mimeType === "image/jpeg") {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }

  if (mimeType === "image/png") {
    return buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  }

  return buffer.length >= 12
    && buffer.subarray(0, 4).toString("ascii") === "RIFF"
    && buffer.subarray(8, 12).toString("ascii") === "WEBP";
}

/** POST: verify a customer's deposit slip for an existing booking. */
export async function POST(req: NextRequest) {
  try {
    if (!hasSameOrigin(req)) {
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

    if (!allowedMimeTypes.has(slip.type) || slip.size === 0 || slip.size > MAX_SLIP_BYTES) {
      return errorResponse("รองรับเฉพาะไฟล์ JPG, PNG หรือ WebP ขนาดไม่เกิน 8 MB", 400);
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

    const mimeType = slip.type as AllowedMimeType;
    const imageBuffer = Buffer.from(await slip.arrayBuffer());
    if (!hasExpectedImageSignature(imageBuffer, mimeType)) {
      return errorResponse("ไฟล์ที่แนบไม่ใช่รูปภาพสลิปที่รองรับ", 400);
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
