// Review findings 3-1 and 3-3: only the Better Auth endpoints the app uses are reachable, and
// get-session never hands the session token (or the client's IP / user agent) to JavaScript.
import pg from "pg";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { createDb } from "../db/client";
import { clearTestData } from "../db/testing/test-database";
import { testDatabaseUrl } from "../db/testing/test-db-url";
import { createAuth } from "./auth";
import {
  ALICE,
  CookieJar,
  createTestClient,
  stubGoogleTokenEndpoint,
  TEST_AUTH_CONFIG,
} from "./testing/fake-google";

const url = testDatabaseUrl();
const pool = new pg.Pool({ connectionString: url });
const { db, close } = createDb(url);
const auth = createAuth(db, TEST_AUTH_CONFIG);
const { request, signIn } = createTestClient(createApp(db, auth));

beforeEach(async () => {
  await clearTestData(pool);
  stubGoogleTokenEndpoint(() => ALICE);
});
afterEach(() => vi.restoreAllMocks());
afterAll(async () => {
  await clearTestData(pool);
  await pool.end();
  await close();
});

const post = (path: string, jar: CookieJar, body: unknown = {}) =>
  request(path, jar, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

describe("/api/auth/* — everything the app does not use is not reachable", () => {
  it.each([
    ["GET", "/account-info"],
    ["POST", "/change-email"],
    ["POST", "/change-password"],
    ["POST", "/delete-user"],
    ["GET", "/delete-user/callback"],
    ["POST", "/get-access-token"],
    ["POST", "/get-session"],
    ["POST", "/link-social"],
    ["GET", "/list-accounts"],
    ["GET", "/list-sessions"],
    ["GET", "/ok"],
    ["POST", "/refresh-token"],
    ["POST", "/request-password-reset"],
    ["POST", "/reset-password"],
    ["GET", "/reset-password/some-token"],
    ["POST", "/revoke-other-sessions"],
    ["POST", "/revoke-session"],
    ["POST", "/revoke-sessions"],
    ["POST", "/send-verification-email"],
    ["POST", "/sign-in/email"],
    ["POST", "/sign-up/email"],
    ["POST", "/unlink-account"],
    ["POST", "/update-session"],
    ["POST", "/update-user"],
    ["GET", "/verify-email"],
    ["POST", "/verify-password"],
    ["GET", "/callback/github"],
  ])("signed in, %s /api/auth%s → 404", async (method, path) => {
    const { jar } = await signIn();
    const res =
      method === "POST"
        ? await post(`/api/auth${path}`, jar)
        : await request(`/api/auth${path}`, jar);

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: "NOT_FOUND", message: "Not found" } });
  });

  it("update-user cannot change the profile any more", async () => {
    const { jar } = await signIn();

    await post("/api/auth/update-user", jar, { name: "Mallory", image: "javascript:alert(1)" });

    const { rows } = await pool.query(`select name from "user"`);
    expect(rows).toEqual([{ name: ALICE.name }]);
  });

  it("the error page of a failed OAuth flow stays reachable", async () => {
    const res = await request("/api/auth/error?error=access_denied", new CookieJar());

    expect(res.status).toBe(200);
  });
});

describe("GET /api/auth/get-session — no secrets in the body", () => {
  it("has the user and the session's id, owner and expiry, never its token, IP or user agent", async () => {
    const { jar } = await signIn();
    const { rows } = await pool.query<{ token: string }>("select token from session");

    const text = await (await request("/api/auth/get-session", jar)).text();
    const body = JSON.parse(text);

    expect(body.user).toMatchObject({ email: ALICE.email, name: ALICE.name });
    expect(body.session.id).toEqual(expect.any(String));
    expect(body.session.userId).toBe(body.user.id);
    expect(body.session.expiresAt).toEqual(expect.any(String));
    for (const field of ["token", "ipAddress", "userAgent"]) {
      expect(body.session).not.toHaveProperty(field);
    }
    expect(text).not.toContain(rows[0]!.token);
  });

  it("signed out → null, as before", async () => {
    const res = await request("/api/auth/get-session", new CookieJar());

    expect(res.status).toBe(200);
    expect(await res.json()).toBeNull();
  });

  it("an ageing session is still extended and its cookie re-sent", async () => {
    const { jar } = await signIn();
    await pool.query(`update session set expires_at = now() + interval '1 day'`);

    const res = await request("/api/auth/get-session", jar);

    expect(res.headers.getSetCookie().join("\n")).toContain("better-auth.session_token=");
    const { rows } = await pool.query<{ extended: boolean }>(
      `select expires_at > now() + interval '6 days' as extended from session`,
    );
    expect(rows).toEqual([{ extended: true }]);
  });
});
