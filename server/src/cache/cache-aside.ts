import type { z } from "zod";
import type { CachePort } from "./cache-port";

/**
 * Max wait for one cache call (get or set). A first guess, not measured: tune it at D-1
 * after timing Upstash ↔ Neon for real. A plain constant on purpose (not env).
 */
export const CACHE_TIMEOUT_MS = 300;

const TIMED_OUT = Symbol("cache timed out");

/** Resolves with the call's value, or with TIMED_OUT after `ms`. Always clears its timer. */
async function withTimeout<T>(call: Promise<T>, ms: number): Promise<T | typeof TIMED_OUT> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<typeof TIMED_OUT>((resolve) => {
    timer = setTimeout(() => resolve(TIMED_OUT), ms);
  });
  try {
    return await Promise.race([call, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export type CacheAsideOptions<T> = {
  /** No cache configured → always `load()`. */
  cache: CachePort | undefined;
  key: string;
  ttlSeconds: number;
  /** Shape a cached value must have to be used; anything else counts as a miss. */
  schema: z.ZodType<T>;
  /** The source of truth (the database). Its errors are NOT swallowed. */
  load: () => Promise<T>;
  timeoutMs?: number;
};

/**
 * Cache-aside, fail-open. The ONLY place that decides how the cache may fail:
 * - get: error, timeout, unparsable JSON or a value the schema rejects → a miss.
 * - miss: `load()`, then store the value. The set is awaited (with the same timeout, never
 *   fire-and-forget: Workers may cut an un-awaited promise); a failed set is ignored.
 * The cache can make a request slower by at most two timeouts, never make it fail.
 */
export async function cacheAside<T>({
  cache,
  key,
  ttlSeconds,
  schema,
  load,
  timeoutMs = CACHE_TIMEOUT_MS,
}: CacheAsideOptions<T>): Promise<T> {
  if (!cache) return load();

  try {
    const raw = await withTimeout(cache.get(key), timeoutMs);
    if (typeof raw === "string") {
      const parsed = schema.safeParse(JSON.parse(raw));
      if (parsed.success) return parsed.data;
    }
  } catch {
    // Cache down or the value is not JSON: same as a miss.
  }

  const value = await load();

  try {
    await withTimeout(cache.set(key, JSON.stringify(value), ttlSeconds), timeoutMs);
  } catch {
    // Could not store it: the request still succeeds with the loaded value.
  }
  return value;
}
