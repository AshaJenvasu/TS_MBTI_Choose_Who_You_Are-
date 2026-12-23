/**
 * The only cache API the rest of the app sees. Values are plain strings: callers own
 * (de)serialization and validation, so no adapter decides how a value is parsed.
 * Implementations: Upstash (upstash-cache.ts) and an in-memory fake for tests.
 */
export type CachePort = {
  /** The stored string, or null on a miss. */
  get(key: string): Promise<string | null>;
  /** Stores `value` under `key` for `ttlSeconds` seconds. */
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
};
