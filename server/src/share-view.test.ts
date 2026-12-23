// S2 — GET /share/:shareToken, end to end through createApp.
// Lives in src/ (not src/sharing/) on purpose: the "someone else's session" case needs
// identity's fake-google, and the sharing-not-to-identity rule checks test files too.
import pg from "pg";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, OPENAPI_CONFIG } from "./app";
import { CHARACTERS } from "./assessment/repositories/seed-data";
import { createDb } from "./db/client";
import { clearTestData } from "./db/testing/test-database";
import { testDatabaseUrl } from "./db/testing/test-db-url";
import { createAuth } from "./identity/auth";
import {
  ALICE,
  type CookieJar,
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
  sub: "google-sub-bob-view",
  email: "bob-view@example.test",
  name: "Bob",
};

// The agreed bodies (same literals as src/sharing/schema/errors.test.ts).
const SHARE_NOT_FOUND = { error: { code: "SHARE_NOT_FOUND", message: "Share link not found" } };
const INVALID_SHARE_TOKEN = {
  error: { code: "INVALID_SHARE_TOKEN", message: "shareToken must be a valid UUID" },
};

const ALLOWED_KEYS = ["character", "goldenPair", "house", "mbtiType"];
const CHARACTER_KEYS = ["body", "imageUrl", "name", "tagline"]; // SHAPE-1: no description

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

/** A result with distinctive axis scores, owned by a guest token (userId null) or a user. */
async function insertResult(userId: string | null = null, mbtiType = "ENFP") {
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

/** A share link row for the result (set up directly: S2 does not depend on POST /share). */
async function insertShareLink(resultId: string) {
  const token = crypto.randomUUID();
  await pool.query(`insert into share_link (result_id, token) values ($1, $2)`, [resultId, token]);
  return token;
}

const view = (shareToken: string, opts: { jar?: CookieJar; token?: string } = {}) => {
  const headers: Record<string, string> = {};
  if (opts.jar) headers.Cookie = opts.jar.header();
  if (opts.token !== undefined) headers["X-Guest-Token"] = opts.token;
  return app.request(`/api/share/${shareToken}`, { headers });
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

describe("GET /share/:shareToken — AC1 valid token", () => {
  it("returns 200 with exactly the SharedResultView, field for field the same as GET /results/:resultId", async () => {
    const guest = await insertResult();
    const shareToken = await insertShareLink(guest.id);
    const own = (await bodyOf(
      await app.request(`/api/results/${guest.id}`, {
        headers: { "X-Guest-Token": guest.guest_token! },
      }),
    )) as Record<string, unknown>;

    const res = await view(shareToken);

    expect(res.status).toBe(200);
    const body = (await bodyOf(res)) as Record<string, unknown>;
    expect(body).toEqual({
      mbtiType: own.mbtiType,
      character: own.character,
      house: own.house,
      goldenPair: own.goldenPair,
    });
    expect(Object.keys(body).sort()).toEqual(ALLOWED_KEYS);
    expect(Object.keys(body.character as object).sort()).toEqual(CHARACTER_KEYS);
  });

  it("the visitor's credentials are ignored: no proof, the owner's guest token, someone else's session → same 200 body", async () => {
    const bob = await signInAs(BOB);
    const guest = await insertResult();
    const shareToken = await insertShareLink(guest.id);

    const responses = [
      await view(shareToken),
      await view(shareToken, { token: guest.guest_token! }),
      await view(shareToken, { jar: bob.jar }),
    ];

    for (const r of responses) expect(r.status).toBe(200);
    const bodies = await Promise.all(responses.map((r) => r.text()));
    expect(new Set(bodies).size).toBe(1);
  });
});

describe("GET /share/:shareToken — AC1 the character is the result's matched character", () => {
  it("matched_character_id points at another type's character → the share shows the same character as GET /results", async () => {
    // An ENFP result whose matched character is ISTJ's: no constraint ties the two together, so
    // the join key decides what a visitor sees. It must be the owner's character (matched_character_id).
    const { rows } = await pool.query<{ id: string; guest_token: string }>(
      `insert into test_result (guest_token, mbti_type, matched_character_id,
                                ei_score, sn_score, tf_score, jp_score)
       select gen_random_uuid(), 'ENFP', c.id, 0, 0, 0, 0
         from "character" c where c.mbti_type = 'ISTJ'
       returning id, guest_token`,
    );
    const result = rows[0]!;
    const shareToken = await insertShareLink(result.id);
    const own = (await bodyOf(
      await app.request(`/api/results/${result.id}`, {
        headers: { "X-Guest-Token": result.guest_token },
      }),
    )) as { mbtiType: string; character: { name: string } };
    // The setup really is mismatched: the owner sees ISTJ's character on an ENFP result.
    expect(own.mbtiType).toBe("ENFP");
    expect(own.character.name).toBe(CHARACTERS.find((c) => c.mbtiType === "ISTJ")!.name);

    const res = await view(shareToken);

    expect(res.status).toBe(200);
    expect(((await bodyOf(res)) as { character: unknown }).character).toEqual(own.character);
  });
});

describe("GET /share/:shareToken — AC2 no personal data", () => {
  it("a signed-in owner's result: the body has no resultId/userId/guestToken/name/email/axis scores/createdAt", async () => {
    const alice = await signInAs(ALICE);
    const mine = await insertResult(alice.userId);
    const guest = await insertResult();
    const tokens = [await insertShareLink(mine.id), await insertShareLink(guest.id)];

    for (const [i, shareToken] of tokens.entries()) {
      const res = await view(shareToken);
      expect(res.status, `link ${i}`).toBe(200);
      const text = await res.text();

      const forbidden = [
        mine.id,
        guest.id,
        alice.userId,
        guest.guest_token!,
        ALICE.name,
        ALICE.email,
        mine.created_at.toISOString().slice(0, 10),
        "-12",
        "-9",
        "11",
      ];
      for (const value of forbidden) expect(text, `link ${i}: ${value}`).not.toContain(value);
      for (const key of [
        "resultId",
        "userId",
        "guestToken",
        "email",
        "Score",
        "createdAt",
        '"id"',
      ]) {
        expect(text, `link ${i}: key ${key}`).not.toContain(key);
      }
    }
  });
});

describe("GET /share/:shareToken — pair-reasons ticket 1: the reasons stay on the owner's page", () => {
  it("the share view of an INTJ result carries no pair reason text", async () => {
    const guest = await insertResult(null, "INTJ");
    const shareToken = await insertShareLink(guest.id);
    const { rows } = await pool.query<Record<string, string>>(
      `select summary, love, friend, work from mbti_type_pair_reason where type_code = 'INTJ'`,
    );
    // As they look inside a JSON body, without the outer quotes: also found within a longer string.
    const texts = rows.flatMap((r) => Object.values(r).map((t) => JSON.stringify(t).slice(1, -1)));
    expect(texts).toHaveLength(12);
    // Control: the owner's own page of the same result does carry every text.
    const own = await app.request(`/api/results/${guest.id}`, {
      headers: { "X-Guest-Token": guest.guest_token! },
    });
    const ownText = await own.text();
    for (const text of texts) expect(ownText).toContain(text);

    const res = await view(shareToken);

    expect(res.status).toBe(200);
    const shared = await res.text();
    expect(Object.keys(JSON.parse(shared)).sort()).toEqual(ALLOWED_KEYS);
    for (const text of texts) expect(shared).not.toContain(text);
  });
});

describe("GET /share/:shareToken — AC4 bad token", () => {
  it("not a UUID → 400 INVALID_SHARE_TOKEN", async () => {
    const res = await view("not-a-uuid");

    expect(res.status).toBe(400);
    expect(await bodyOf(res)).toEqual(INVALID_SHARE_TOKEN);
  });

  // "The no-owner-check load is never called for an unknown token" is enforced at compile time:
  // findResultAfterShareTokenCheck takes a ShareVerifiedResultId, minted only by findResultIdByToken.
  it("well-formed UUID that is no link → 404 SHARE_NOT_FOUND", async () => {
    const guest = await insertResult();
    await insertShareLink(guest.id); // a link exists, just not this one
    // A result id used as a share token must not open the result either.
    const responses = [await view(crypto.randomUUID()), await view(guest.id)];

    for (const r of responses) {
      expect(r.status).toBe(404);
      expect(await bodyOf(r)).toEqual(SHARE_NOT_FOUND);
    }
  });
});

describe("GET /share/:shareToken — AC6 the link still works after the result is claimed", () => {
  it("guest link → claim into an account → the same link gives the same body, letter for letter", async () => {
    const alice = await signInAs(ALICE);
    const guest = await insertResult();
    const shareToken = await insertShareLink(guest.id);
    const before = await view(shareToken);
    expect(before.status).toBe(200);
    const beforeText = await before.text();

    const claimed = await app.request(`/api/results/${guest.id}/claim`, {
      method: "POST",
      headers: { Cookie: alice.jar.header(), "X-Guest-Token": guest.guest_token! },
    });
    expect(claimed.status).toBe(200);
    // The result now belongs to Alice and has no guest token any more.
    const { rows } = await pool.query(
      `select user_id, guest_token from test_result where id = $1`,
      [guest.id],
    );
    expect(rows).toEqual([{ user_id: alice.userId, guest_token: null }]);

    const after = await view(shareToken);

    expect(after.status).toBe(200);
    expect(await after.text()).toBe(beforeText);
  });
});

describe("GET /share/:shareToken — OpenAPI", () => {
  it("is documented as public (no security requirement) with 200/400/404 and the allowlisted 200 schema", () => {
    const doc = app.getOpenAPIDocument(OPENAPI_CONFIG);
    const op = doc.paths?.["/api/share/{shareToken}"]?.get;

    expect(op).toBeDefined();
    expect(doc.security).toBeUndefined();
    expect(op?.security ?? []).toEqual([]);
    expect(Object.keys(op?.responses ?? {}).sort()).toEqual(["200", "400", "404", "500"]);

    // The 200 schema (inline or a component) lists exactly the allowlisted properties.
    const schema = (op?.responses?.["200"] as { content?: Record<string, { schema?: unknown }> })
      ?.content?.["application/json"]?.schema as { $ref?: string; properties?: object } | undefined;
    const resolved = schema?.$ref
      ? (doc.components?.schemas?.[schema.$ref.split("/").pop()!] as { properties?: object })
      : schema;
    expect(Object.keys(resolved?.properties ?? {}).sort()).toEqual(ALLOWED_KEYS);
  });
});
