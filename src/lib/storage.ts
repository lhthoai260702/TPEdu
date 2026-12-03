import { put } from "@vercel/blob";
import fs from "fs";
import path from "path";

const MIME_MAP: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".wmf": "image/wmf",
  ".emf": "image/emf",
};

export function guessContentType(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  return MIME_MAP[ext] || "application/octet-stream";
}

function hasVercelBlobConfig(): { enabled: boolean; token?: string } {
  if (process.env.BLOB_STORE_ID) {
    return { enabled: true };
  }
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    return { enabled: true, token: process.env.BLOB_READ_WRITE_TOKEN };
  }
  for (const [key, value] of Object.entries(process.env)) {
    if (key.endsWith("_READ_WRITE_TOKEN") && value) {
      return { enabled: true, token: value };
    }
  }
  return { enabled: false };
}

/**
 * Upload a file to Vercel Blob when BLOB_STORE_ID (OIDC) or *_READ_WRITE_TOKEN is configured,
 * or save to local public/uploads/ during local development.
 *
 * @param relativeKey Path relative to uploads root, e.g. "17123-abc.png" or "docx/batch1/img1.png"
 * @param data Buffer or UTF-8 string content
 * @param contentType Optional MIME type
 * @returns Public URL (https://...blob.vercel-storage.com/... or /uploads/...)
 */
export async function uploadFile(
  relativeKey: string,
  data: Buffer | string,
  contentType?: string
): Promise<string> {
  const cleanKey = relativeKey.replace(/^\/+/, "");
  const resolvedContentType = contentType || guessContentType(cleanKey);
  const blobCfg = hasVercelBlobConfig();

  if (blobCfg.enabled) {
    const blob = await put(`uploads/${cleanKey}`, data, {
      access: "public",
      contentType: resolvedContentType,
      addRandomSuffix: false,
      allowOverwrite: true,
      ...(blobCfg.token ? { token: blobCfg.token } : {}),
    });
    return blob.url;
  }

  if (process.env.VERCEL === "1") {
    throw new Error(
      "Chưa cấu hình Vercel Blob Storage (thiếu BLOB_STORE_ID hoặc BLOB_READ_WRITE_TOKEN trên Production). Vui lòng gắn Blob Store vào project trên Vercel rồi Redeploy."
    );
  }

  // Fallback: local filesystem (for local development without Vercel Blob token)
  const fullPath = path.join(process.cwd(), "public", "uploads", cleanKey);
  const dir = path.dirname(fullPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (typeof data === "string") {
    fs.writeFileSync(fullPath, data, "utf8");
  } else {
    fs.writeFileSync(fullPath, data);
  }
  return `/uploads/${cleanKey}`;
}
