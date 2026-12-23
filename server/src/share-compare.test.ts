// S3 — GET /share/:shareToken/compare?myResultId=..., end to end through createApp.
// Lives in src/ (not src/sharing/) on purpose: sessions need identity's fake-google, and the
// sharing-not-to-identity rule checks test files too.
import pg from "pg";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, OPENAPI_CONFIG } from "./app";
import { createDb } from "./db/client";
import { clearTestData } from "./db/testing/test-database";
import { testDatabaseUrl } from "./db/testing/test-db-url";
import { createAuth } from "./identity/auth";
import {
  ALICE,
  CookieJar,
  createTestClient,
  type GoogleProfile,
  stubGoogleTokenEndpoint,
  TEST_AUTH_CONFIG,
} from "./identity/testing/fake-google";

// Test Postgres (a *_test database): created, migrated and seeded by src/db/testing/global-setup.ts.
const url = testDatabaseUrl();
const pool = new pg.Pool({ connectionString: url });
const { db, close } = createDb(url);
const auth = createAuth(db, TEST_AUTH_CONFIG);
const app = createApp(db, auth);
const client = createTestClient(app);

const BOB: GoogleProfile = {
  sub: "google-sub-bob-compare",
  email: "bob-compare@example.test",
  name: "Bob",
};

// The agreed bodies (same literals as src/sharing/schema/errors.test.ts).
const NOT_FOUND = { error: { code: "RESULT_NOT_FOUND", message: "Result not found" } };
const AUTH_REQUIRED = {
  error: { code: "AUTH_REQUIRED", message: "X-Guest-Token header is required" },
};
const BAD_ID = { error: { code: "INVALID_RESULT_ID", message: "resultId must be a valid UUID" } };
const SHARE_NOT_FOUND = { error: { code: "SHARE_NOT_FOUND", message: "Share link not found" } };
const INVALID_SHARE_TOKEN = {
  error: { code: "INVALID_SHARE_TOKEN", message: "shareToken must be a valid UUID" },
};

let googleUser: GoogleProfile = ALICE;

beforeEach(async () => {
  await clearTestData(pool);
  googleUser = ALICE;
  stubGoogleTokenEndpoint(() => googleUser);
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await clearTestData(pool);
  await pool.end();
  await close();
});

async function signInAs(who: GoogleProfile) {
  googleUser = who;
  const { jar } = await client.signIn();
  const { rows } = await pool.query<{ id: string }>(`select id from "user" where email = $1`, [
    who.email,
  ]);
  return { jar, userId: rows[0]!.id };
}

/** A result of `mbtiType` (distinctive scores), owned by a guest token (userId null) or a user. */
async function insertResult(mbtiType: string, userId: string | null = null) {
  const { rows } = await pool.query<{ id: string; guest_token: string | null; created_at: Date }>(
    `insert into test_result (user_id, guest_token, mbti_type, matched_character_id,
                              ei_score, sn_score, tf_score, jp_score)
     select $1, case when $1::text is null then gen_random_uuid() end, c.mbti_type, c.id, 11, -9, 7, -12
       from "character" c where c.mbti_type = $2
     returning id, guest_token, created_at`,
    [userId, mbtiType],
  );
  return rows[0]!;
}

/** A share link row for the result (set up directly: S3 does not depend on POST /share). */
async function insertShareLink(resultId: string) {
  const token = crypto.randomUUID();
  await pool.query(`insert into share_link (result_id, token) values ($1, $2)`, [resultId, token]);
  return token;
}

type CompareOpts = { jar?: CookieJar; token?: string };

/** myResultId undefined → the query parameter is left out. */
const compare = (shareToken: string, myResultId: string | undefined, opts: CompareOpts = {}) => {
  const headers: Record<string, string> = {};
  if (opts.jar) headers.Cookie = opts.jar.header();
  if (opts.token !== undefined) headers["X-Guest-Token"] = opts.token;
  const query = myResultId === undefined ? "" : `?myResultId=${encodeURIComponent(myResultId)}`;
  return app.request(`/api/share/${shareToken}/compare${query}`, { headers });
};

/** JSON when the body is JSON, the raw text otherwise (so a wrong body fails on toEqual). */
const bodyOf = async (res: Response): Promise<unknown> => {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

const fakeSession = () => {
  const jar = new CookieJar();
  jar.set("better-auth.session_token", "not-a-real-token.not-a-real-signature");
  return jar;
};

describe("GET /share/:shareToken/compare — AC1 owner compares", () => {
  it.each([
    ["GOLDEN_PAIR", "ENFP", "INFJ"],
    ["COMPATIBLE", "ENFP", "INTJ"], // silver pair: N kept, E/I + T/F + J/P flipped
    ["CHALLENGING", "ENFP", "ISTJ"],
    ["NEUTRAL", "ENFP", "ENTP"],
    ["NEUTRAL", "ENFP", "INFP"], // was COMPATIBLE under the placeholder rule
  ])(
    "guest token: %s (%s vs %s) → 200 { label, myType, theirType }",
    async (label, mine, theirs) => {
      const me = await insertResult(mine);
      const shareToken = await insertShareLink((await insertResult(theirs)).id);

      const res = await compare(shareToken, me.id, { token: me.guest_token! });

      expect(res.status).toBe(200);
      expect(await bodyOf(res)).toEqual({ label, myType: mine, theirType: theirs });
    },
  );

  it("session: the signed-in owner of myResultId compares", async () => {
    const alice = await signInAs(ALICE);
    const mine = await insertResult("ISTJ", alice.userId);
    const shareToken = await insertShareLink((await insertResult("ENFP")).id);

    const res = await compare(shareToken, mine.id, { jar: alice.jar });

    expect(res.status).toBe(200);
    expect(await bodyOf(res)).toEqual({
      label: "CHALLENGING",
      myType: "ISTJ",
      theirType: "ENFP",
    });
  });
});

describe("GET /share/:shareToken/compare — AC7 my own link", () => {
  it("comparing my result with the link of that same result → SAME_TYPE", async () => {
    const me = await insertResult("ENFP");
    const shareToken = await insertShareLink(me.id);

    const res = await compare(shareToken, me.id, { token: me.guest_token! });

    expect(res.status).toBe(200);
    expect(await bodyOf(res)).toEqual({ label: "SAME_TYPE", myType: "ENFP", theirType: "ENFP" });
  });
});

describe("GET /share/:shareToken/compare — AC5 not found (API1: one identical 404)", () => {
  it("unknown token (proof sent) → 404 SHARE_NOT_FOUND", async () => {
    const me = await insertResult("ENFP");
    await insertShareLink((await insertResult("INFJ")).id); // a link exists, just not this one

    const responses = [
      await compare(crypto.randomUUID(), me.id, { token: me.guest_token! }),
      await compare(me.id, me.id, { token: me.guest_token! }), // a result id is not a token
    ];

    for (const r of responses) {
      expect(r.status).toBe(404);
      expect(await bodyOf(r)).toEqual(SHARE_NOT_FOUND);
    }
  });

  it("myResultId missing or someone else's (guest and user) → the same 404 RESULT_NOT_FOUND body", async () => {
    const bob = await signInAs(BOB);
    const alice = await signInAs(ALICE);
    const me = await insertResult("ENFP");
    const otherGuest = await insertResult("INFJ");
    const bobs = await insertResult("ISTJ", bob.userId);
    const shareToken = await insertShareLink((await insertResult("INFP")).id);

    const responses = [
      await compare(shareToken, crypto.randomUUID(), { token: me.guest_token! }), // no such result
      await compare(shareToken, otherGuest.id, { token: me.guest_token! }), // another guest's
      await compare(shareToken, otherGuest.id, { token: crypto.randomUUID() }), // wrong token
      await compare(shareToken, bobs.id, { jar: alice.jar }), // another user's (session)
      await compare(shareToken, bobs.id, { token: me.guest_token! }), // user-owned, guest proof
    ];

    const texts = await Promise.all(responses.map((r) => r.text()));
    for (const r of responses) expect(r.status).toBe(404);
    expect(new Set(texts).size).toBe(1);
    expect(await bodyOf(new Response(texts[0]))).toEqual(NOT_FOUND);
  });
});

describe("GET /share/:shareToken/compare — AC6 bad params", () => {
  it("myResultId missing / not a UUID → 400 INVALID_RESULT_ID", async () => {
    const me = await insertResult("ENFP");
    const shareToken = await insertShareLink(me.id);

    for (const r of [
      await compare(shareToken, undefined, { token: me.guest_token! }),
      await compare(shareToken, "not-a-uuid", { token: me.guest_token! }),
    ]) {
      expect(r.status).toBe(400);
      expect(await bodyOf(r)).toEqual(BAD_ID);
    }
  });

  it("shareToken not a UUID → 400 INVALID_SHARE_TOKEN", async () => {
    const me = await insertResult("ENFP");

    const res = await compare("not-a-uuid", me.id, { token: me.guest_token! });

    expect(res.status).toBe(400);
    expect(await bodyOf(res)).toEqual(INVALID_SHARE_TOKEN);
  });
});

describe("GET /share/:shareToken/compare — AC10 no proof", () => {
  it("no proof / empty X-Guest-Token (even with a valid session) / invalid session cookie → 400 AUTH_REQUIRED", async () => {
    const alice = await signInAs(ALICE);
    const mine = await insertResult("ENFP", alice.userId);
    const shareToken = await insertShareLink((await insertResult("INFJ")).id);

    for (const r of [
      await compare(shareToken, mine.id),
      await compare(shareToken, mine.id, { token: "" }),
      await compare(shareToken, mine.id, { token: "", jar: alice.jar }),
      await compare(shareToken, mine.id, { jar: fakeSession() }),
    ]) {
      expect(r.status).toBe(400);
      expect(await bodyOf(r)).toEqual(AUTH_REQUIRED);
    }
  });
});

describe("GET /share/:shareToken/compare — AC11 check order (zod-openapi: query → param → header, then the handler)", () => {
  it("myResultId AND shareToken malformed → INVALID_RESULT_ID (query is validated before the path param)", async () => {
    const res = await compare("not-a-uuid", "not-a-uuid", { token: crypto.randomUUID() });

    expect(res.status).toBe(400);
    expect(await bodyOf(res)).toEqual(BAD_ID);
  });

  it("shareToken malformed AND empty X-Guest-Token → INVALID_SHARE_TOKEN (path param before header)", async () => {
    const res = await compare("not-a-uuid", crypto.randomUUID(), { token: "" });

    expect(res.status).toBe(400);
    expect(await bodyOf(res)).toEqual(INVALID_SHARE_TOKEN);
  });

  it("unknown token AND no proof → 400 AUTH_REQUIRED (proof before the token lookup)", async () => {
    const res = await compare(crypto.randomUUID(), crypto.randomUUID());

    expect(res.status).toBe(400);
    expect(await bodyOf(res)).toEqual(AUTH_REQUIRED);
  });

  it("unknown token AND someone else's myResultId → 404 SHARE_NOT_FOUND (token before the owner check)", async () => {
    const me = await insertResult("ENFP");
    const other = await insertResult("INFJ");

    const res = await compare(crypto.randomUUID(), other.id, { token: me.guest_token! });

    expect(res.status).toBe(404);
    expect(await bodyOf(res)).toEqual(SHARE_NOT_FOUND);
  });
});

describe("GET /share/:shareToken/compare — AC8 response shape", () => {
  it("only label, myType, theirType: no ids, names, emails, tokens, scores or dates anywhere", async () => {
    const alice = await signInAs(ALICE);
    const mine = await insertResult("ENFP", alice.userId);
    const theirs = await insertResult("INFJ");
    const shareToken = await insertShareLink(theirs.id);

    const res = await compare(shareToken, mine.id, { jar: alice.jar });

    expect(res.status).toBe(200);
    const text = await res.text();
    expect(Object.keys(JSON.parse(text)).sort()).toEqual(["label", "myType", "theirType"]);
    const forbidden = [
      mine.id,
      theirs.id,
      shareToken,
      alice.userId,
      theirs.guest_token!,
      ALICE.name,
      ALICE.email,
      mine.created_at.toISOString().slice(0, 10),
      "-12",
      "-9",
      "11",
    ];
    for (const value of forbidden) expect(text, value).not.toContain(value);
  });
});

describe("GET /share/:shareToken/compare — OpenAPI", () => {
  it("is documented with the same security as /share and 200/400/404/500", () => {
    const doc = app.getOpenAPIDocument(OPENAPI_CONFIG);
    const op = doc.paths?.["/api/share/{shareToken}/compare"]?.get;

    expect(op).toBeDefined();
    expect(op?.security).toEqual(doc.paths?.["/api/share"]?.post?.security);
    expect(op?.security).toEqual([{}, { sessionCookie: [] }]);
    expect(Object.keys(op?.responses ?? {}).sort()).toEqual(["200", "400", "404", "500"]);
  });

  it("the 200 schema has exactly label (the 5 codes), myType, theirType", () => {
    const doc = app.getOpenAPIDocument(OPENAPI_CONFIG);
    const op = doc.paths?.["/api/share/{shareToken}/compare"]?.get;
    const schema = (op?.responses?.["200"] as { content?: Record<string, { schema?: unknown }> })
      ?.content?.["application/json"]?.schema as
      | { $ref?: string; properties?: Record<string, { enum?: string[] }> }
      | undefined;
    const resolved = schema?.$ref
      ? (doc.components?.schemas?.[schema.$ref.split("/").pop()!] as {
          properties?: Record<string, { enum?: string[] }>;
        })
      : schema;

    expect(Object.keys(resolved?.properties ?? {}).sort()).toEqual([
      "label",
      "myType",
      "theirType",
    ]);
    expect([...(resolved?.properties?.label?.enum ?? [])].sort()).toEqual([
      "CHALLENGING",
      "COMPATIBLE",
      "GOLDEN_PAIR",
      "NEUTRAL",
      "SAME_TYPE",
    ]);
  });
});
