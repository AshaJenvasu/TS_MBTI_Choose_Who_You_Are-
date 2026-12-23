// Test-only CachePort fakes: an in-memory Map that logs every call, one that always
// throws, and one that never answers. No network.
import type { CachePort } from "../cache-port";

export type CacheCall =
  | { op: "get"; key: string }
  | { op: "set"; key: string; value: string; ttlSeconds: number };

/** In-memory cache: `store` holds the values, `calls` logs every get/set (keys and values). */
export function createMemoryCache() {
  const store = new Map<string, string>();
  const calls: CacheCall[] = [];
  const cache: CachePort = {
    async get(key) {
      calls.push({ op: "get", key });
      return store.get(key) ?? null;
    },
    async set(key, value, ttlSeconds) {
      calls.push({ op: "set", key, value, ttlSeconds });
      store.set(key, value);
    },
  };
  return { cache, store, calls };
}

/** A cache that is down: every get and set rejects. */
export function failingCache(): CachePort {
  return {
    get: () => Promise.reject(new Error("cache down (test)")),
    set: () => Promise.reject(new Error("cache down (test)")),
  };
}

/** A cache that hangs: get and set never settle (only a timeout gets past them). */
export function hangingCache(): CachePort {
  return {
    get: () => new Promise<string | null>(() => {}),
    set: () => new Promise<void>(() => {}),
  };
}
