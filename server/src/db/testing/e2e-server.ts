import { createApp } from "../../app";
import { createAuth } from "../../identity/auth";
import { createDb } from "../client";
import { prepareTestDatabase } from "./prepare-test-database";
import { resolveTestDatabaseUrl } from "./test-database";

// The API for the e2e run of client/: the real app on the test database, never on DATABASE_URL.
// Not the dev server: no cache (so no real Upstash), no dev routes, and sign-in is built from
// placeholders, so no real auth secret is read. Started by client/playwright.config.ts.
const PORT = 8791;

const url = resolveTestDatabaseUrl({
  TEST_DATABASE_URL: process.env.TEST_DATABASE_URL,
  DATABASE_URL: process.env.DATABASE_URL,
});
await prepareTestDatabase(url);

const { db } = createDb(url);
const auth = createAuth(db, {
  baseURL: `http://127.0.0.1:${PORT}`,
  secret: "e2e-placeholder-not-a-real-secret-000", // secret-ok: placeholder, the e2e run signs nobody in
  googleClientId: "e2e-placeholder",
  googleClientSecret: "e2e-placeholder", // secret-ok: placeholder, no call to Google is made
});
const app = createApp(db, auth);

// Loopback only, as in src/dev.ts.
export default { hostname: "127.0.0.1", port: PORT, fetch: app.fetch };
