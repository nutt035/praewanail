import "server-only";

import crypto from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { extensionByMimeType, privateUploadsRoot } from "./private-uploads";
import { isR2Configured, r2GetObject, r2PutObject } from "./r2-storage";

export type LineImageMime = "image/jpeg" | "image/png" | "image/webp";

const extensionByMime = extensionByMimeType;

function root() {
  return path.join(privateUploadsRoot(), "line-chat");
}

function r2LineKey(chatUserId: string, imageId: string, ext: string) {
  return `private/line-chat/${chatUserId}/${imageId}.${ext}`;
}

export function detectLineImageMime(buffer: Buffer): LineImageMime {
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  return "image/jpeg";
}

export async function storeLineImage(chatUserId: string, buffer: Buffer, mimeType: LineImageMime) {
  const imageId = crypto.randomUUID();
  const ext = extensionByMime[mimeType];

  if (isR2Configured()) {
    await r2PutObject(r2LineKey(chatUserId, imageId, ext), buffer, mimeType, { isPrivate: true });
    return { imageId, url: `/api/chat/images/${chatUserId}/${imageId}` };
  }

  const directory = path.join(root(), chatUserId);
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  await fs.writeFile(path.join(directory, `${imageId}.${ext}`), buffer, { mode: 0o600, flag: "wx" });
  return { imageId, url: `/api/chat/images/${chatUserId}/${imageId}` };
}

export async function readLineImage(chatUserId: string, imageId: string) {
  if (isR2Configured()) {
    for (const mimeType of Object.keys(extensionByMime) as LineImageMime[]) {
      const obj = await r2GetObject(r2LineKey(chatUserId, imageId, extensionByMime[mimeType]), { isPrivate: true });
      if (obj) return { bytes: obj.bytes, mimeType };
    }
    return null;
  }

  for (const mimeType of Object.keys(extensionByMime) as LineImageMime[]) {
    try {
      const bytes = await fs.readFile(path.join(root(), chatUserId, `${imageId}.${extensionByMime[mimeType]}`));
      return { bytes, mimeType };
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
    }
  }
  return null;
}
