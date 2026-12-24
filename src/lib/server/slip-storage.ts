import "server-only";

import crypto from "crypto";
import { promises as fs } from "fs";
import path from "path";
import { extensionByMimeType, privateUploadsRoot, type ImageMimeType } from "./private-uploads";
import { isR2Configured, r2DeleteObject, r2GetObject, r2ListKeys, r2PutObject } from "./r2-storage";

export type SlipMimeType = ImageMimeType;

const mimeTypeByExtension: Record<string, SlipMimeType> = {
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

function bookingDirectory(bookingId: string): string {
  return path.join(privateUploadsRoot(), "slips", bookingId);
}

function r2SlipPrefix(bookingId: string): string {
  return `private/slips/${bookingId}/`;
}

export async function storeBookingSlip(
  bookingId: string,
  imageBuffer: Buffer,
  mimeType: SlipMimeType,
): Promise<void> {
  const extension = extensionByMimeType[mimeType];
  const filename = `${Date.now()}-${crypto.randomUUID()}.${extension}`;

  if (isR2Configured()) {
    const prefix = r2SlipPrefix(bookingId);
    await r2PutObject(`${prefix}${filename}`, imageBuffer, mimeType, { isPrivate: true });
    const keys = (await r2ListKeys(prefix, { isPrivate: true }))
      .filter((key) => mimeTypeByExtension[path.extname(key).toLowerCase()])
      .sort();
    await Promise.all(keys.slice(0, -5).map((key) => r2DeleteObject(key, { isPrivate: true })));
    return;
  }

  const directory = bookingDirectory(bookingId);
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  await fs.writeFile(path.join(directory, filename), imageBuffer, { mode: 0o600, flag: "wx" });

  const storedFiles = (await fs.readdir(directory))
    .filter((entry) => mimeTypeByExtension[path.extname(entry).toLowerCase()])
    .sort();

  await Promise.all(
    storedFiles.slice(0, -5).map((entry) => fs.unlink(path.join(directory, entry))),
  );
}

export async function readLatestBookingSlip(
  bookingId: string,
): Promise<{ bytes: Buffer; mimeType: SlipMimeType } | null> {
  if (isR2Configured()) {
    const keys = (await r2ListKeys(r2SlipPrefix(bookingId), { isPrivate: true }))
      .filter((key) => mimeTypeByExtension[path.extname(key).toLowerCase()])
      .sort();
    const latestKey = keys.at(-1);
    if (!latestKey) return null;
    const obj = await r2GetObject(latestKey, { isPrivate: true });
    if (!obj) return null;
    const ext = path.extname(latestKey).toLowerCase();
    return {
      bytes: obj.bytes,
      mimeType: mimeTypeByExtension[ext],
    };
  }

  const directory = bookingDirectory(bookingId);

  let entries: string[];
  try {
    entries = await fs.readdir(directory);
  } catch (error: unknown) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return null;
    throw error;
  }

  const filename = entries
    .filter((entry) => mimeTypeByExtension[path.extname(entry).toLowerCase()])
    .sort()
    .at(-1);

  if (!filename) return null;

  const extension = path.extname(filename).toLowerCase();
  return {
    bytes: await fs.readFile(path.join(directory, filename)),
    mimeType: mimeTypeByExtension[extension],
  };
}
