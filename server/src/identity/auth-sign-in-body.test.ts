// Security findings S-1 and S-5: POST /api/auth/sign-in/social takes only the fields Google
// sign-in needs (an anonymous caller cannot store large data in `verification`, nor sign in
// with an ID token), and every /api/auth/* body is capped at 2 KB.
import pg from "pg";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { createDb } from "../db/client";
import { clearTestData } from "../db/testing/test-database";
import { testDatabaseUrl } from "../db/testing/test-db-url";
import { createAuth } from "./auth";
import {
  ALICE,
  BASE,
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

const SIGN_IN = "/api/auth/sign-in/social";
const INVALID = {
  error: { code: "INVALID_SIGN_IN_REQUEST", message: "Invalid sign-in request" },
};
const TOO_LARGE = { error: { code: "PAYLOAD_TOO_LARGE", message: "Request body is too large" } };
const URL_FIELDS = ["callbackURL", "errorCallbackURL", "newUserCallbackURL"] as const;
/** Exactly what the dev sign-in page (and so a real browser today) sends. */
const NORMAL_BODY = { provider: "google", callbackURL: PAGE, errorCallbackURL: PAGE };
/** A same-origin relative path of exactly `length` characters. */
const path = (length: number) => `/${"x".repeat(length - 1)}`;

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

const send = (raw: string, contentType = "application/json") =>
  request(SIGN_IN, new CookieJar(), {
    method: "POST",
    headers: { "Content-Type": contentType },
    body: raw,
  });
const post = (body: unknown) => send(JSON.stringify(body));

const count = async (table: "verification" | "session" | '"user"') => {
  const { rows } = await pool.query<{ n: string }>(`select count(*) as n from ${table}`);
  return Number(rows[0]!.n);
};

async function expectRefused(res: Response) {
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual(INVALID);
  expect(await count("verification")).toBe(0);
}

describe("normal Google sign-in is unchanged", () => {
  it("the dev page body signs in and creates a session", async () => {
    const { res, jar } = await signIn();

    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(PAGE);
    expect(jar.header()).toMatch(/better-auth\.session_token=/);
    expect(await count("session")).toBe(1);
  });

  it("all three URLs at 512 characters are accepted, and the stored row stays small", async () => {
    const res = await post({
      provider: "google",
      callbackURL: path(512),
      errorCallbackURL: path(512),
      newUserCallbackURL: path(512),
    });

    expect(res.status).toBe(200);
    const { rows } = await pool.query<{ n: number }>("select length(value) as n from verification");
    expect(rows).toHaveLength(1);
    expect(rows[0]!.n).toBeLessThan(2048);
  });

  it("a streamed body without Content-Length still reaches Better Auth", async () => {
    const res = await app.request(
      new Request(`${BASE}${SIGN_IN}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: BASE },
        body: new Blob([JSON.stringify(NORMAL_BODY)]).stream(),
        duplex: "half",
      } as RequestInit),
    );

    expect(res.status).toBe(200);
    expect(((await res.json()) as { url: string }).url).toContain("accounts.google.com");
  });
});

describe("sign-in/social — only the allowed fields", () => {
  it.each([
    ["additionalData", { pad: "x".repeat(100) }],
    ["scopes", ["https://example.test/scope"]],
    ["loginHint", "someone@example.test"],
    ["additionalParams", { access_type: "offline" }],
    ["disableRedirect", true],
    ["requestSignUp", true],
    ["idToken", { token: "not-even-a-jwt" }],
    ["somethingNew", "x"],
  ])("%s → 400, nothing stored", async (field, value) => {
    await expectRefused(await post({ ...NORMAL_BODY, [field]: value }));
  });

  it("a __proto__ key → 400, nothing stored", async () => {
    await expectRefused(await send(`{"provider":"google","__proto__":{"a":1}}`));
  });

  it.each(URL_FIELDS)("%s of 513 characters → 400, nothing stored", async (field) => {
    await expectRefused(await post({ ...NORMAL_BODY, [field]: path(513) }));
  });

  it.each([
    ["another provider", { ...NORMAL_BODY, provider: "github" }],
    ["no provider", { callbackURL: PAGE }],
    ["a URL that is not a string", { ...NORMAL_BODY, callbackURL: 1 }],
    ["an array", [NORMAL_BODY]],
    ["null", null],
  ])("%s → 400, nothing stored", async (_name, body) => {
    await expectRefused(await post(body));
  });

  it("a body that is not JSON → 400", async () => {
    await expectRefused(await send("{not json"));
  });

  it.each(["text/plain", "application/x-www-form-urlencoded"])("%s → 415", async (type) => {
    const res = await send(JSON.stringify(NORMAL_BODY), type);

    expect(res.status).toBe(415);
    expect(await res.json()).toEqual({
      error: { code: "UNSUPPORTED_MEDIA_TYPE", message: "Content-Type must be application/json" },
    });
    expect(await count("verification")).toBe(0);
  });
});

describe("sign-in/social — ID token sign-in is closed (S-5)", () => {
  /** A token the library accepts: signed by a key served from Google's (stubbed) JWKS URL. */
  async function acceptableIdToken() {
    const { publicKey, privateKey } = await crypto.subtle.generateKey(
      {
        name: "RSASSA-PKCS1-v1_5",
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: "SHA-256",
      },
      true,
      ["sign", "verify"],
    );
    const jwk = { ...(await crypto.subtle.exportKey("jwk", publicKey)), kid: "k", alg: "RS256" };
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ keys: [jwk] }));
    const part = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
    const now = Math.floor(Date.now() / 1000);
    const unsigned = `${part({ alg: "RS256", typ: "JWT", kid: "k" })}.${part({
      iss: "https://accounts.google.com",
      aud: TEST_AUTH_CONFIG.googleClientId,
      sub: ALICE.sub,
      email: ALICE.email,
      email_verified: true,
      name: ALICE.name,
      iat: now,
      exp: now + 3600,
    })}`;
    const signature = await crypto.subtle.sign(
      "RSASSA-PKCS1-v1_5",
      privateKey,
      new TextEncoder().encode(unsigned),
    );
    return `${unsigned}.${Buffer.from(signature).toString("base64url")}`;
  }

  it("a valid Google ID token → 400, no user and no session", async () => {
    const token = await acceptableIdToken();

    const res = await post({ provider: "google", idToken: { token } });

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual(INVALID);
    expect(res.headers.getSetCookie()).toEqual([]);
    expect(await count('"user"')).toBe(0);
    expect(await count("session")).toBe(0);
  });
});

describe("/api/auth/* — body limit of 2 KB", () => {
  const LIMIT = 2 * 1024;
  const jsonOfSize = (bytes: number) => `{"pad":"${"x".repeat(bytes - 10)}"}`;
  const sized = (route: string, body: string) =>
    app.request(`${BASE}${route}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "content-length": String(body.length),
        Origin: BASE,
      },
      body,
    });

  it.each([SIGN_IN, "/api/auth/sign-out", "/api/auth/callback/google"])(
    "%s: one byte over → 413",
    async (route) => {
      const res = await sized(route, jsonOfSize(LIMIT + 1));

      expect(res.status).toBe(413);
      expect(await res.json()).toEqual(TOO_LARGE);
    },
  );

  it("a streamed body over the limit → 413", async () => {
    const res = await app.request(
      new Request(`${BASE}${SIGN_IN}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: BASE },
        body: new Blob([jsonOfSize(LIMIT + 1)]).stream(),
        duplex: "half",
      } as RequestInit),
    );

    expect(res.status).toBe(413);
  });

  it("exactly 2 KB is not cut off", async () => {
    expect((await sized(SIGN_IN, jsonOfSize(LIMIT))).status).toBe(400);
  });

  it("other routes keep their own limit", async () => {
    expect((await sized("/api/test/submit", jsonOfSize(LIMIT + 1))).status).toBe(400);
  });
});
