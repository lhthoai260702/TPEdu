import { getDb } from "./db";

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

declare global {
  // eslint-disable-next-line no-var
  var __azotaRateLimitStore: Map<string, RateLimitEntry> | undefined;
}

function getMemoryStore(): Map<string, RateLimitEntry> {
  if (!global.__azotaRateLimitStore) {
    global.__azotaRateLimitStore = new Map();
  }
  return global.__azotaRateLimitStore;
}

/**
 * Extracts client IP preferring trusted proxy headers (Vercel / Cloudflare)
 * before falling back to generic x-forwarded-for.
 */
export function getClientIp(request: Request): string {
  const vercelIp = request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
  if (vercelIp) return vercelIp;

  const cfIp = request.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }

  return "unknown";
}

function checkRateLimitMemory(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSeconds: number } {
  const store = getMemoryStore();
  const now = Date.now();

  if (store.size > 2000) {
    for (const [k, entry] of store.entries()) {
      if (entry.resetAt <= now) {
        store.delete(k);
      }
    }
  }

  const existing = store.get(key);
  if (!existing || existing.resetAt <= now) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (existing.count >= maxRequests) {
    const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    return { allowed: false, retryAfterSeconds };
  }

  existing.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Persistent rate limiter backed by Turso/SQLite (`rate_limits` table) so limits
 * hold across Vercel serverless instances and cold starts.
 */
export async function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const now = Date.now();
  try {
    const db = await getDb();

    // Opportunistic cleanup of expired keys (~5% of requests)
    if (Math.random() < 0.05) {
      await db.run("DELETE FROM rate_limits WHERE reset_at <= ?", now);
    }

    const row = await db.get<{ count: number; reset_at: number }>(
      "SELECT count, reset_at FROM rate_limits WHERE key = ?",
      key
    );

    if (!row || row.reset_at <= now) {
      await db.run(
        `INSERT INTO rate_limits (key, count, reset_at)
         VALUES (?, 1, ?)
         ON CONFLICT(key) DO UPDATE SET count = 1, reset_at = excluded.reset_at`,
        key,
        now + windowMs
      );
      return { allowed: true, retryAfterSeconds: 0 };
    }

    if (row.count >= maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((row.reset_at - now) / 1000));
      return { allowed: false, retryAfterSeconds };
    }

    await db.run("UPDATE rate_limits SET count = count + 1 WHERE key = ?", key);
    return { allowed: true, retryAfterSeconds: 0 };
  } catch (err) {
    console.warn("[RateLimit] Falling back to in-memory store:", err);
    return checkRateLimitMemory(key, maxRequests, windowMs);
  }
}

function getRateLimitStatusMemory(
  key: string,
  maxRequests: number
): { allowed: boolean; retryAfterSeconds: number } {
  const store = getMemoryStore();
  const now = Date.now();
  const existing = store.get(key);

  if (!existing || existing.resetAt <= now) {
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (existing.count >= maxRequests) {
    const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    return { allowed: false, retryAfterSeconds };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

function recordRateLimitFailureMemory(key: string, windowMs: number): void {
  const store = getMemoryStore();
  const now = Date.now();

  if (store.size > 2000) {
    for (const [k, entry] of store.entries()) {
      if (entry.resetAt <= now) {
        store.delete(k);
      }
    }
  }

  const existing = store.get(key);
  if (!existing || existing.resetAt <= now) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }

  existing.count += 1;
}

/**
 * Checks whether a rate limit key is currently blocked without incrementing its counter.
 */
export async function getRateLimitStatus(
  key: string,
  maxRequests: number
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const now = Date.now();
  try {
    const db = await getDb();
    const row = await db.get<{ count: number; reset_at: number }>(
      "SELECT count, reset_at FROM rate_limits WHERE key = ?",
      key
    );

    if (!row || row.reset_at <= now) {
      return { allowed: true, retryAfterSeconds: 0 };
    }

    if (row.count >= maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((row.reset_at - now) / 1000));
      return { allowed: false, retryAfterSeconds };
    }

    return { allowed: true, retryAfterSeconds: 0 };
  } catch (err) {
    console.warn("[RateLimit] Falling back to in-memory store:", err);
    return getRateLimitStatusMemory(key, maxRequests);
  }
}

/**
 * Records a failed attempt against a rate limit key within the given window.
 */
export async function recordRateLimitFailure(
  key: string,
  windowMs: number
): Promise<void> {
  const now = Date.now();
  try {
    const db = await getDb();

    // Opportunistic cleanup of expired keys (~5% of requests)
    if (Math.random() < 0.05) {
      await db.run("DELETE FROM rate_limits WHERE reset_at <= ?", now);
    }

    await db.run(
      `INSERT INTO rate_limits (key, count, reset_at)
       VALUES (?, 1, ?)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE WHEN rate_limits.reset_at <= ? THEN 1 ELSE rate_limits.count + 1 END,
         reset_at = CASE WHEN rate_limits.reset_at <= ? THEN excluded.reset_at ELSE rate_limits.reset_at END`,
      key,
      now + windowMs,
      now,
      now
    );
  } catch (err) {
    console.warn("[RateLimit] Falling back to in-memory store:", err);
    recordRateLimitFailureMemory(key, windowMs);
  }
}

export async function resetRateLimit(key: string): Promise<void> {
  getMemoryStore().delete(key);
  try {
    const db = await getDb();
    await db.run("DELETE FROM rate_limits WHERE key = ?", key);
  } catch {
    // ignore cleanup error
  }
}
