import type { CachePort } from "./cache-port";
import { upstashCacheFromConfig } from "./upstash-cache";

const URL_VAR = "UPSTASH_REDIS_REST_URL";
const TOKEN_VAR = "UPSTASH_REDIS_REST_TOKEN";

/**
 * The cache switch, read once at startup (dev.ts). Empty counts as not set.
 * - neither set → no cache (the app reads the database as before)
 * - only one set → no cache + one warning naming the missing variable (never any value)
 * - both set → Upstash cache (building it makes no network call)
 */
export function cacheFromEnv(
  env: Record<string, string | undefined> = process.env,
  warn: (message: string) => void = console.warn,
): CachePort | undefined {
  const url = env[URL_VAR];
  const token = env[TOKEN_VAR];
  if (url && token) return upstashCacheFromConfig({ url, token });
  if (url || token) {
    warn(`Cache disabled: ${url ? TOKEN_VAR : URL_VAR} is not set (set both or neither).`);
  }
  return undefined;
}
