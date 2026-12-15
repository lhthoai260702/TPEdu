import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getDb } from "./db";

interface R2PutOptions {
  httpMetadata?: {
    contentType?: string;
    cacheControl?: string;
  };
}

interface R2ObjectBodyLike {
  arrayBuffer(): Promise<ArrayBuffer>;
  httpMetadata?: {
    contentType?: string;
  };
  httpEtag?: string;
}

interface R2BucketLike {
  put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | string | ReadableStream | Blob | null,
    options?: R2PutOptions
  ): Promise<unknown>;
  get(key: string): Promise<R2ObjectBodyLike | null>;
}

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

declare global {
  // eslint-disable-next-line no-var
  var __azotaUploadedFilesTableReady: boolean | undefined;
}

async function ensureUploadedFilesTable(): Promise<void> {
  if (global.__azotaUploadedFilesTableReady) return;
  const db = await getDb();
  await db.exec(`
    CREATE TABLE IF NOT EXISTS uploaded_files (
      key TEXT PRIMARY KEY,
      content_type TEXT NOT NULL,
      data_base64 TEXT NOT NULL,
      size INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  global.__azotaUploadedFilesTableReady = true;
}

export function guessContentType(filename: string): string {
  const dotIdx = filename.lastIndexOf(".");
  const ext = dotIdx >= 0 ? filename.slice(dotIdx).toLowerCase() : "";
  return MIME_MAP[ext] || "application/octet-stream";
}

async function getR2UploadsBucket(): Promise<R2BucketLike | null> {
  try {
    const ctx = await getCloudflareContext({ async: true });
    const env = ctx?.env as Record<string, unknown> | undefined;
    const bucket = env?.UPLOADS_BUCKET as R2BucketLike | undefined;
    if (bucket && typeof bucket.put === "function" && typeof bucket.get === "function") {
      return bucket;
    }
  } catch {
    // Not running inside Cloudflare Workers / OpenNext context (e.g. plain next dev)
  }
  return null;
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
 * Upload a file with priority:
 * 1. Cloudflare R2 binding (`UPLOADS_BUCKET`) — native, zero-egress storage on Cloudflare Workers.
 * 2. Vercel Blob (optional fallback if configured).
 * 3. Turso/LibSQL `uploaded_files` table on Production (zero extra config, 5 GB free on Turso).
 * 4. Local `public/uploads/` filesystem (local development only).
 */
export async function uploadFile(
  relativeKey: string,
  data: Buffer | string,
  contentType?: string
): Promise<string> {
  const cleanKey = relativeKey.replace(/^\/+/, "");
  const resolvedContentType = contentType || guessContentType(cleanKey);

  // 1. Cloudflare R2 (preferred when R2 is enabled)
  const r2Bucket = await getR2UploadsBucket();
  if (r2Bucket) {
    const objectKey = `uploads/${cleanKey}`;
    const payload = typeof data === "string" ? data : new Uint8Array(data);
    await r2Bucket.put(objectKey, payload, {
      httpMetadata: {
        contentType: resolvedContentType,
        cacheControl: "public, max-age=31536000, immutable",
      },
    });

    const publicBase = process.env.R2_PUBLIC_URL?.trim().replace(/\/+$/, "");
    if (publicBase) {
      return `${publicBase}/${objectKey}`;
    }
    return `/api/uploads/${cleanKey}`;
  }

  // 2. Optional Vercel Blob fallback
  const blobCfg = hasVercelBlobConfig();
  if (blobCfg.enabled) {
    const { put } = await import("@vercel/blob");
    const blob = await put(`uploads/${cleanKey}`, data, {
      access: "public",
      contentType: resolvedContentType,
      addRandomSuffix: false,
      allowOverwrite: true,
      ...(blobCfg.token ? { token: blobCfg.token } : {}),
    });
    return blob.url;
  }

  // 3. Production fallback: store in Turso `uploaded_files` table (served via /api/uploads/...)
  if (process.env.TURSO_DATABASE_URL?.trim() || process.env.NODE_ENV === "production") {
    const buf = typeof data === "string" ? Buffer.from(data, "utf8") : data;
    if (buf.byteLength > 8 * 1024 * 1024) {
      throw new Error("Tệp tải lên quá lớn (tối đa 8MB khi lưu trực tiếp trên Database).");
    }
    await ensureUploadedFilesTable();
    const db = await getDb();
    await db.run(
      `INSERT OR REPLACE INTO uploaded_files (key, content_type, data_base64, size)
       VALUES (?, ?, ?, ?)`,
      cleanKey,
      resolvedContentType,
      buf.toString("base64"),
      buf.byteLength
    );
    return `/api/uploads/${cleanKey}`;
  }

  // 4. Local filesystem fallback (local dev)
  const [fs, path] = await Promise.all([import("fs"), import("path")]);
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

/**
 * Reads an uploaded file from Cloudflare R2, Turso `uploaded_files`, or local `public/uploads/`.
 */
export async function readUploadedFile(
  relativeKey: string
): Promise<{ data: Buffer; contentType: string; etag?: string } | null> {
  const cleanKey = relativeKey.replace(/^\/+/, "");
  if (!cleanKey || cleanKey.includes("..") || cleanKey.includes("\0")) {
    return null;
  }

  // 1. Cloudflare R2
  const r2Bucket = await getR2UploadsBucket();
  if (r2Bucket) {
    const obj = await r2Bucket.get(`uploads/${cleanKey}`);
    if (obj) {
      const arrayBuf = await obj.arrayBuffer();
      return {
        data: Buffer.from(arrayBuf),
        contentType: obj.httpMetadata?.contentType || guessContentType(cleanKey),
        etag: obj.httpEtag,
      };
    }
  }

  // 2. Turso `uploaded_files` table
  if (process.env.TURSO_DATABASE_URL?.trim() || process.env.NODE_ENV === "production") {
    try {
      await ensureUploadedFilesTable();
      const db = await getDb();
      const row = await db.get<{ content_type: string; data_base64: string }>(
        "SELECT content_type, data_base64 FROM uploaded_files WHERE key = ?",
        cleanKey
      );
      if (row) {
        return {
          data: Buffer.from(row.data_base64, "base64"),
          contentType: row.content_type || guessContentType(cleanKey),
        };
      }
    } catch {
      // fall through to local dev check
    }
  }

  // 3. Local dev fallback (skip dynamic fs import on production / Workers)
  if (process.env.NODE_ENV === "production" || process.env.TURSO_DATABASE_URL?.trim()) {
    return null;
  }
  try {
    const [fs, path] = await Promise.all([import("fs"), import("path")]);
    const allowedRoot = path.resolve(process.cwd(), "public", "uploads");
    const fullPath = path.resolve(allowedRoot, cleanKey);
    if (!fullPath.startsWith(allowedRoot + path.sep) || !fs.existsSync(fullPath)) {
      return null;
    }
    return {
      data: fs.readFileSync(fullPath),
      contentType: guessContentType(cleanKey),
    };
  } catch {
    return null;
  }
}
