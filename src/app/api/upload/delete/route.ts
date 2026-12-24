import { NextRequest, NextResponse } from "next/server";
import { unlink } from "fs/promises";
import path from "path";
import { isR2Configured, r2DeleteObject } from "@/lib/server/r2-storage";

const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(process.cwd(), "uploads");

export async function POST(req: NextRequest) {
  try {
    const { path: filePath } = await req.json();

    if (!filePath || typeof filePath !== "string") {
      return NextResponse.json({ error: "No path" }, { status: 400 });
    }

    const normalized = filePath.replace(/^\/+/, "");
    if (normalized.includes("..")) {
      return NextResponse.json({ error: "Invalid path" }, { status: 400 });
    }

    if (isR2Configured()) {
      await r2DeleteObject(normalized);
      return NextResponse.json({ success: true });
    }

    const fullPath = path.join(UPLOAD_DIR, normalized);
    if (!fullPath.startsWith(UPLOAD_DIR)) {
      return NextResponse.json({ error: "Invalid path" }, { status: 400 });
    }

    await unlink(fullPath);
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Delete error:", err);
    return NextResponse.json({ error: "Delete failed" }, { status: 500 });
  }
}
