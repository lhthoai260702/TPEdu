import { NextResponse } from "next/server";
import { wmfToSvg } from "@/lib/wmf-to-svg";
import { getCurrentUser } from "@/lib/auth";
import { readUploadedFile } from "@/lib/storage";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const relPath = url.searchParams.get("path") || "";

  if (relPath.includes("..") || relPath.includes("\0")) {
    return NextResponse.json({ error: "Invalid path" }, { status: 400 });
  }

  // Restrict strictly to uploads/docx/ (.wmf or .emf)
  let relativeKey = "";
  if (relPath.startsWith("/uploads/docx/")) {
    relativeKey = relPath.slice("/uploads/".length);
  } else if (relPath.startsWith("/api/uploads/docx/")) {
    relativeKey = relPath.slice("/api/uploads/".length);
  } else {
    return NextResponse.json({ error: "Invalid path" }, { status: 400 });
  }

  const lower = relativeKey.toLowerCase();
  if (!lower.endsWith(".wmf") && !lower.endsWith(".emf")) {
    return NextResponse.json({ error: "Unsupported file type" }, { status: 400 });
  }

  const file = await readUploadedFile(relativeKey);
  if (!file) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const svg = wmfToSvg(file.data);

  return new NextResponse(svg, {
    status: 200,
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
