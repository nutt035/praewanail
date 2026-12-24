import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json(
    {
      name: "Antoinette Admin",
      short_name: "Admin Nail",
      description: "ระบบจัดการหลังบ้าน Antoinette Nail",
      id: "/admin",
      start_url: "/admin",
      scope: "/",
      display: "standalone",
      background_color: "#FFF8FA",
      theme_color: "#E86A82",
      icons: [
        {
          src: "/web-app-icon-192.png",
          sizes: "192x192",
          type: "image/png",
        },
        {
          src: "/web-app-icon-512.png",
          sizes: "512x512",
          type: "image/png",
        },
      ],
    },
    {
      headers: {
        "Content-Type": "application/manifest+json; charset=utf-8",
      },
    },
  );
}
