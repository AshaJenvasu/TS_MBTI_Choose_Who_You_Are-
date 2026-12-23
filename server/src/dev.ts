import { createApp } from "./app";
import { cacheFromEnv } from "./cache/cache-from-env";
import { createDb } from "./db/client";
import { DEV_PATHS, mountDevRoutes } from "./dev-routes";
import { authConfigFromEnv, createAuth } from "./identity/auth";

// Local dev server only (Bun). Not the Workers entry: that needs wrangler.toml later.
const { db } = createDb();
const auth = createAuth(db, authConfigFromEnv());
// Optional: both UPSTASH_REDIS_REST_* set → cache on; neither → off; one → off + a warning.
const cache = cacheFromEnv();
const app = createApp(db, auth, cache);

// Dev only (never in createApp): API docs and the Google sign-in test page.
mountDevRoutes(app);

const port = Number(process.env.PORT ?? 8787);

console.log(`API:        http://localhost:${port}/api`);
console.log(`Scalar:     http://localhost:${port}${DEV_PATHS.scalar}`);
console.log(`OpenAPI:    http://localhost:${port}${DEV_PATHS.openapi}`);
console.log(`Auth test:  http://localhost:${port}${DEV_PATHS.authTest}`);

// `bun run` serves a default export with { hostname, port, fetch }.
// Loopback only: Bun's default (0.0.0.0) would expose this dev server to the network.
export default { hostname: "127.0.0.1", port, fetch: app.fetch };
