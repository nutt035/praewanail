import "server-only";

import crypto from "node:crypto";
import jpeg from "jpeg-js";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import type { ImageMimeType } from "./private-uploads";

export function hashQrText(qrText: string): string {
  return crypto.createHash("sha256").update(qrText.trim()).digest("hex");
}

const MAX_SCAN_WIDTH = 1400;

function downscaleRgba(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): { data: Uint8ClampedArray; width: number; height: number } {
  if (width <= MAX_SCAN_WIDTH) {
    return { data, width, height };
  }

  const step = Math.ceil(width / MAX_SCAN_WIDTH);
  const targetWidth = Math.floor(width / step);
  const targetHeight = Math.floor(height / step);
  const scaled = new Uint8ClampedArray(targetWidth * targetHeight * 4);

  for (let y = 0; y < targetHeight; y++) {
    const srcRow = y * step * width;
    const dstRow = y * targetWidth;
    for (let x = 0; x < targetWidth; x++) {
      const srcIdx = (srcRow + x * step) * 4;
      const dstIdx = (dstRow + x) * 4;
      scaled[dstIdx] = data[srcIdx];
      scaled[dstIdx + 1] = data[srcIdx + 1];
      scaled[dstIdx + 2] = data[srcIdx + 2];
      scaled[dstIdx + 3] = data[srcIdx + 3];
    }
  }

  return { data: scaled, width: targetWidth, height: targetHeight };
}

/**
 * ตรวจจับ QR Code บนรูปภาพในเครื่อง Server (ไม่เสีย AI Token และไม่เสียโควตา SlipOK)
 * ใช้กรองเฉพาะรูปที่มี QR Code ก่อนส่งไปตรวจสลิปกับ SlipOK
 */
export function detectSlipQrCode(
  imageBuffer: Buffer,
  mimeType: ImageMimeType,
): string | null {
  try {
    let rawData: Uint8ClampedArray;
    let width: number;
    let height: number;

    if (mimeType === "image/jpeg") {
      const decoded = jpeg.decode(imageBuffer, {
        useTArray: true,
        maxMemoryUsageInMB: 128,
      });
      width = decoded.width;
      height = decoded.height;
      rawData = new Uint8ClampedArray(
        decoded.data.buffer,
        decoded.data.byteOffset,
        decoded.data.byteLength,
      );
    } else if (mimeType === "image/png") {
      const decoded = PNG.sync.read(imageBuffer);
      width = decoded.width;
      height = decoded.height;
      rawData = new Uint8ClampedArray(
        decoded.data.buffer,
        decoded.data.byteOffset,
        decoded.data.byteLength,
      );
    } else {
      return null;
    }

    const scaled = downscaleRgba(rawData, width, height);
    const result = jsQR(scaled.data, scaled.width, scaled.height, {
      inversionAttempts: "dontInvert",
    });

    const text = result?.data?.trim() || "";
    if (text.length < 20) return null;

    return text;
  } catch (error: unknown) {
    console.warn("[QR_DETECTOR_FAILED]", error instanceof Error ? error.message : error);
    return null;
  }
}
