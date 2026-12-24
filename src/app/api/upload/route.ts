import { NextRequest, NextResponse } from "next/server";
import { writeFile, mkdir } from "fs/promises";
import path from "path";
import { isR2Configured, r2PublicUrl, r2PutObject } from "@/lib/server/r2-storage";

const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(process.cwd(), "uploads");
const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL || "";

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const folder = (formData.get("folder") as string) || "estimations";

    if (!file) return NextResponse.json({ error: "No file" }, { status: 400 });

    const ext = file.name.split(".").pop() || "jpg";
    const fileName = `${Date.now()}_${Math.random().toString(36).substring(7)}.${ext}`;
    const safeFolder = folder.replace(/[^a-zA-Z0-9_-]/g, "") || "estimations";
    const storagePath = `${safeFolder}/${fileName}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    if (isR2Configured()) {
      await r2PutObject(storagePath, buffer, file.type || "image/jpeg");
      return NextResponse.json({
        success: true,
        url: r2PublicUrl(storagePath),
        path: storagePath,
      });
    }

    const folderPath = path.join(UPLOAD_DIR, safeFolder);
    await mkdir(folderPath, { recursive: true });
    await writeFile(path.join(folderPath, fileName), buffer);

    const publicUrl = `${BASE_URL}/uploads/${storagePath}`;
    return NextResponse.json({ success: true, url: publicUrl, path: storagePath });
  } catch (err) {
    console.error("Upload error:", err);
    return NextResponse.json({ error: "Upload failed" }, { status: 500 });
  }
}
