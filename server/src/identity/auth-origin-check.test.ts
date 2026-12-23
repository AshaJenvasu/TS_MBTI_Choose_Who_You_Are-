// Security finding S-6: Better Auth turns its origin and CSRF checks off by itself when the
// env says "this is a test run" (TEST, or NODE_ENV=test). Vitest sets both, so this file runs
// under exactly the condition a mis-configured server would be in.
import pg from "pg";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { createDb } from "../db/client";
import { clearTestData } from "../db/testing/test-database";
import { testDatabaseUrl } from "../db/testing/test-db-url";
import { authConfigFromEnv, createAuth } from "./auth";
import {
  ALICE,
  CookieJar,
  createTestClient,
  PAGE,
  stubGoogleTokenEndpoint,
  TEST_AUTH_CONFIG,
} from "./testing/fake-google";

const url = testDatabaseUrl();
const pool = new pg.Pool({ connectionString: url });
const { db, close } = createDb(url);
const app = createApp(db, createAuth(db, TEST_AUTH_CONFIG));
const { request, signIn } = createTestClient(app);

const OTHER = "https://evil.example";

beforeEach(async () => {
  await clearTestData(pool);
  stubGoogleTokenEndpoint(() => ALICE);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());
afterAll(async () => {
  await clearTestData(pool);
  await pool.end();
  await close();
});

const count = async (table: "verification" | "session") => {
  const { rows } = await pool.query<{ n: string }>(`select count(*) as n from ${table}`);
  return Number(rows[0]!.n);
};

it("positive control: this run is marked as a test run for the library", () => {
  expect(process.env.TEST).toBeTruthy();
});

describe("origin and CSRF checks stay on in a test-marked process", () => {
  it.each(["callbackURL", "errorCallbackURL", "newUserCallbackURL"])(
    "sign-in with a foreign %s → 403, nothing stored",
    async (field) => {
      const res = await request("/api/auth/sign-in/social", new CookieJar(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: "google", callbackURL: PAGE, [field]: `${OTHER}/x` }),
      });

      expect(res.status).toBe(403);
      expect(await count("verification")).toBe(0);
    },
  );

  it.each([
    ["another origin", { Origin: OTHER }],
    ["no origin", {}],
  ])("sign-out with the cookie from %s → 403, session kept", async (_name, headers) => {
    const { jar } = await signIn();

    const res = await app.request("http://localhost:8787/api/auth/sign-out", {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json", Cookie: jar.header() },
      body: "{}",
    });

    expect(res.status).toBe(403);
    expect(await count("session")).toBe(1);
  });

  it("sign-out from the app's own origin still works", async () => {
    const { jar } = await signIn();

    const res = await request("/api/auth/sign-out", jar, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });

    expect(res.status).toBe(200);
    expect(await count("session")).toBe(0);
  });
});

describe("authConfigFromEnv refuses to start in a test-marked process", () => {
  const VALID = {
    BETTER_AUTH_URL: "http://localhost:8787",
    BETTER_AUTH_SECRET: TEST_AUTH_CONFIG.secret,
    GOOGLE_CLIENT_ID: "id",
    GOOGLE_CLIENT_SECRET: "client-secret",
  };

  it.each([
    ["nothing extra", {}],
    ["TEST empty", { TEST: "" }],
    ["TEST=false", { TEST: "false" }],
    ["NODE_ENV=production", { NODE_ENV: "production" }],
    ["NODE_ENV=development", { NODE_ENV: "development" }],
    ["TEST_DATABASE_URL only", { TEST_DATABASE_URL: "anything" }],
  ])("starts with %s", (_name, extra) => {
    expect(authConfigFromEnv({ ...VALID, ...extra }).baseURL).toBe(VALID.BETTER_AUTH_URL);
  });

  it.each([
    ["TEST", { TEST: "1" }],
    ["TEST", { TEST: "true" }],
    ["TEST", { TEST: "0" }],
    ["NODE_ENV", { NODE_ENV: "test" }],
  ])("throws, naming %s (%o)", (name, extra) => {
    expect(() => authConfigFromEnv({ ...VALID, ...extra })).toThrow(
      new RegExp(`Refusing to start.*${name}`),
    );
  });

  it("the message never carries a configured value", () => {
    expect.assertions(2);
    try {
      authConfigFromEnv({ ...VALID, TEST: "marker-value" });
    } catch (error) {
      expect((error as Error).message).not.toContain(VALID.BETTER_AUTH_SECRET);
      expect((error as Error).message).not.toContain("marker-value");
    }
  });
});
