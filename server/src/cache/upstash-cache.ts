import { Redis } from "@upstash/redis";
import type { CachePort } from "./cache-port";

/** The two Upstash calls the adapter uses (a stub of these is enough in tests). */
export type UpstashClient = Pick<Redis, "get" | "set">;

/** CachePort over an Upstash client. TTL goes to Redis as `EX` seconds. */
export function createUpstashCache(client: UpstashClient): CachePort {
  return {
    get: (key) => client.get<string>(key),
    async set(key, value, ttlSeconds) {
      await client.set(key, value, { ex: ttlSeconds });
    },
  };
}

/**
 * Builds the real client. No network until the first command.
 * automaticDeserialization: false → values come back as the exact stored string;
 * parsing and validation happen in one place (cacheAside), never silently in the client.
 */
export function upstashCacheFromConfig(config: { url: string; token: string }): CachePort {
  return createUpstashCache(
    new Redis({ url: config.url, token: config.token, automaticDeserialization: false }),
  );
}
