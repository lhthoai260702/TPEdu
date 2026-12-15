import { NextResponse } from "next/server";
import { readUploadedFile } from "@/lib/storage";
import { getCurrentUser } from "@/lib/auth";

function getEdgeCache(): Cache | null {
  try {
    const c = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;
    return c && typeof c.match === "function" && typeof c.put === "function" ? c : null;
  } catch {
    return null;
  }
}

export async function GET(
  request: Request,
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

  // Exam media lives under `docx/`; other keys are student assignment submissions and require auth.
  const isPublicExamMedia = relativeKey.startsWith("docx/");
  if (!isPublicExamMedia) {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  // Check Cloudflare Edge Cache first for exam media so 30+ students loading the same image
  // hit Turso & base64-decode only once instead of 30+ times inside 128MB RAM.
  const edgeCache = isPublicExamMedia ? getEdgeCache() : null;
  const cacheKey = edgeCache ? new Request(request.url, { method: "GET" }) : null;
  if (edgeCache && cacheKey) {
    try {
      const cached = await edgeCache.match(cacheKey);
      if (cached) {
        return cached;
      }
    } catch {
      // ignore edge cache read error
    }
  }

  const file = await readUploadedFile(relativeKey);
  if (!file) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const headers: Record<string, string> = {
    "Content-Type": file.contentType,
    "Cache-Control": isPublicExamMedia
      ? "public, max-age=31536000, immutable"
      : "private, max-age=3600",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy":
      "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
  };
  if (file.etag) {
    headers["ETag"] = file.etag;
  }

  const response = new NextResponse(new Uint8Array(file.data), {
    status: 200,
    headers,
  });

  if (edgeCache && cacheKey) {
    try {
      await edgeCache.put(cacheKey, response.clone());
    } catch {
      // ignore edge cache write error
    }
  }

  return response;
}
