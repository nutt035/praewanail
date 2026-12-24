import { NextRequest, NextResponse } from "next/server";
import { isR2Configured, r2PublicUrl } from "@/lib/server/r2-storage";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  const { path: segments } = await context.params;
  const key = segments.join("/").replace(/^\/+/, "");

  if (!key || key.includes("..") || !isR2Configured()) {
    return new NextResponse("Not found", { status: 404 });
  }

  return NextResponse.redirect(r2PublicUrl(key), 307);
}
