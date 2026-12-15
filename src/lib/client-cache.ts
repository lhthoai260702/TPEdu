const DEFAULT_TTL_MS = 60_000;
const MAX_CACHE_ENTRIES = 100;

const cache = new Map<string, { data: unknown; updatedAt: number }>();

export function getCached<T>(key: string, maxAgeMs: number = DEFAULT_TTL_MS): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (maxAgeMs > 0 && Date.now() - entry.updatedAt > maxAgeMs) {
    cache.delete(key);
    return null;
  }
  return entry.data as T;
}

export function setCached<T>(key: string, data: T): void {
  if (cache.size >= MAX_CACHE_ENTRIES && !cache.has(key)) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) {
      cache.delete(oldestKey);
    }
  }
  cache.set(key, { data, updatedAt: Date.now() });
}

export function invalidateCached(key: string): void {
  cache.delete(key);
}

export function clearClientCache(): void {
  cache.clear();
}
