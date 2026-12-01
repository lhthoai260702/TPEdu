import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { wmfToSvg } from "@/lib/wmf-to-svg";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const relPath = url.searchParams.get("path") || "";

  // Restrict strictly to public/uploads/docx/
  if (!relPath.startsWith("/uploads/docx/") || relPath.includes("..")) {
    return NextResponse.json({ error: "Invalid path" }, { status: 400 });
  }

  const fullPath = path.join(process.cwd(), "public", relPath);
  if (!fs.existsSync(fullPath)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const buf = fs.readFileSync(fullPath);
  const svg = wmfToSvg(buf);

  return new NextResponse(svg, {
    status: 200,
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "no-cache",
    },
  });
}
