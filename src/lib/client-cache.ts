const cache = new Map<string, { data: unknown; updatedAt: number }>();

export function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  return entry ? (entry.data as T) : null;
}

export function setCached<T>(key: string, data: T): void {
  cache.set(key, { data, updatedAt: Date.now() });
}

export function invalidateCached(key: string): void {
  cache.delete(key);
}

export function clearClientCache(): void {
  cache.clear();
}
