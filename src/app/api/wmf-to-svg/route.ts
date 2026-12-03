import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { wmfToSvg } from "@/lib/wmf-to-svg";
import { getCurrentUser } from "@/lib/auth";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const relPath = url.searchParams.get("path") || "";

  // Restrict strictly to public/uploads/docx/ and .wmf/.emf files
  if (!relPath.startsWith("/uploads/docx/") || relPath.includes("..") || relPath.includes("\0")) {
    return NextResponse.json({ error: "Invalid path" }, { status: 400 });
  }

  const allowedRoot = path.resolve(process.cwd(), "public", "uploads", "docx");
  const fullPath = path.resolve(process.cwd(), "public", relPath.replace(/^\/+/, ""));
  if (!fullPath.startsWith(allowedRoot + path.sep)) {
    return NextResponse.json({ error: "Invalid path" }, { status: 400 });
  }

  const ext = path.extname(fullPath).toLowerCase();
  if (ext !== ".wmf" && ext !== ".emf") {
    return NextResponse.json({ error: "Unsupported file type" }, { status: 400 });
  }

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
