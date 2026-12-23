// Manual smoke test against the real Upstash (never run by `bun run test`).
// Run: `bun run cache:smoke` from server/ (Bun loads server/.env).
// Uses a throwaway key outside the `type-compat:` space with a 60 s TTL, deletes it after.
// Prints only OK or FAIL: never a value, URL, token or error message (which may echo the command).
import { Redis } from "@upstash/redis";

const url = process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN;

async function main(): Promise<boolean> {
  if (!url || !token) return false;
  const redis = new Redis({ url, token, automaticDeserialization: false });
  const key = `smoke:cache-1:${crypto.randomUUID()}`;
  const value = crypto.randomUUID();
  try {
    await redis.set(key, value, { ex: 60 });
    const read = await redis.get<string>(key);
    return read === value;
  } finally {
    await redis.del(key);
  }
}

let ok = false;
try {
  ok = await main();
} catch {
  ok = false;
}
console.log(ok ? "OK" : "FAIL");
if (!ok) process.exitCode = 1;
