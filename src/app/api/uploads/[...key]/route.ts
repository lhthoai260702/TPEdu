import { NextResponse } from "next/server";
import { readUploadedFile } from "@/lib/storage";

export async function GET(
  _request: Request,
  context: { params: Promise<{ key: string[] }> }
) {
  const { key } = await context.params;
  if (!Array.isArray(key) || key.length === 0) {
    return NextResponse.json({ error: "Invalid path" }, { status: 400 });
  }

  const relativeKey = key.join("/");
  if (relativeKey.includes("..") || relativeKey.includes("\0")) {
    return NextResponse.json({ error: "Invalid path" }, { status: 400 });
  }

  const file = await readUploadedFile(relativeKey);
  if (!file) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const headers: Record<string, string> = {
    "Content-Type": file.contentType,
    "Cache-Control": "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
  };
  if (file.etag) {
    headers["ETag"] = file.etag;
  }

  return new NextResponse(new Uint8Array(file.data), {
    status: 200,
    headers,
  });
}
