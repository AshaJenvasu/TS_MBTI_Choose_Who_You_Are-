// S1 — POST /share, end to end through createApp.
// Lives in src/ (not src/sharing/) on purpose: signing in needs identity's fake-google, and the
// sharing-not-to-identity rule checks test files too.
import pg from "pg";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, OPENAPI_CONFIG } from "./app";
import { drizzle } from "drizzle-orm/node-postgres";
import type { Db } from "./db/client";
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
// The app's own pool (same as createDb, default max 10), kept here so AC3 can prove that the
// racing requests really held two connections at the same time.
const appPool = new pg.Pool({ connectionString: url });
const db = drizzle(appPool) as Db;
const close = () => appPool.end();
let activeClients = 0;
let maxActiveClients = 0;
appPool.on("acquire", () => {
  activeClients++;
  maxActiveClients = Math.max(maxActiveClients, activeClients);
});
appPool.on("release", () => {
  activeClients--;
});
const auth = createAuth(db, TEST_AUTH_CONFIG);
const app = createApp(db, auth);
const client = createTestClient(app);

const BOB: GoogleProfile = {
  sub: "google-sub-bob-share",
  email: "bob-share@example.test",
  name: "Bob",
};

// The agreed bodies (same literals as src/sharing/schema/errors.test.ts).
const NOT_FOUND = { error: { code: "RESULT_NOT_FOUND", message: "Result not found" } };
const AUTH_REQUIRED = {
  error: { code: "AUTH_REQUIRED", message: "X-Guest-Token header is required" },
};
const BAD_ID = { error: { code: "INVALID_RESULT_ID", message: "resultId must be a valid UUID" } };
// Malformed JSON: same shape as POST /test/submit (its body-validation code + this message).
const BAD_JSON = {
  error: { code: "INVALID_RESULT_ID", message: "Request body must be valid JSON" },
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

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

/** A result owned by a guest token (userId null) or by a user. */
async function insertResult(userId: string | null = null) {
  const { rows } = await pool.query<{ id: string; guest_token: string | null }>(
    `insert into test_result (user_id, guest_token, mbti_type, matched_character_id,
                              ei_score, sn_score, tf_score, jp_score)
     select $1, case when $1::text is null then gen_random_uuid() end, c.mbti_type, c.id, 0, 0, 0, 0
       from "character" c where c.mbti_type = 'ENFP'
     returning id, guest_token`,
    [userId],
  );
  return { id: rows[0]!.id, token: rows[0]!.guest_token };
}

const shareRows = async (resultId?: string) =>
  (
    await pool.query<{ result_id: string; token: string }>(
      resultId === undefined
        ? `select result_id, token from share_link`
        : `select result_id, token from share_link where result_id = $1`,
      resultId === undefined ? [] : [resultId],
    )
  ).rows;

type ShareOpts = { jar?: CookieJar; token?: string };

const share = (body: unknown, opts: ShareOpts = {}) => {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (opts.jar) headers.Cookie = opts.jar.header();
  if (opts.token !== undefined) headers["X-Guest-Token"] = opts.token;
  return app.request("/api/share", { method: "POST", headers, body: JSON.stringify(body) });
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

describe("POST /share — AC1 first share", () => {
  it("guest token: returns 201 with { shareToken } and exactly one share_link row", async () => {
    const guest = await insertResult();

    const res = await share({ resultId: guest.id }, { token: guest.token! });

    expect(res.status).toBe(201);
    const body = (await bodyOf(res)) as { shareToken: string };
    expect(body.shareToken).toMatch(UUID);
    expect(await shareRows(guest.id)).toEqual([{ result_id: guest.id, token: body.shareToken }]);
  });

  it("session: returns 201 for a result the signed-in user owns", async () => {
    const alice = await signInAs(ALICE);
    const mine = await insertResult(alice.userId);

    const res = await share({ resultId: mine.id }, { jar: alice.jar });

    expect(res.status).toBe(201);
    const body = (await bodyOf(res)) as { shareToken: string };
    expect(body.shareToken).toMatch(UUID);
    expect(await shareRows(mine.id)).toHaveLength(1);
  });
});

describe("POST /share — AC2 share again", () => {
  it("returns 200 with the same shareToken, still one row", async () => {
    const guest = await insertResult();
    const first = (await bodyOf(await share({ resultId: guest.id }, { token: guest.token! }))) as {
      shareToken: string;
    };

    const again = await share({ resultId: guest.id }, { token: guest.token! });

    expect(again.status).toBe(200);
    expect(await bodyOf(again)).toEqual({ shareToken: first.shareToken });
    expect(await shareRows(guest.id)).toHaveLength(1);
  });
});

describe("POST /share — AC3 two shares at the same time", () => {
  it("both get the same shareToken, one 201 and one 200, and there is one row", async () => {
    // Several rounds: one race per fresh result, both requests in flight together.
    const overlaps: number[] = [];
    for (let round = 0; round < 5; round++) {
      const guest = await insertResult();
      maxActiveClients = activeClients;

      const responses = await Promise.all([
        share({ resultId: guest.id }, { token: guest.token! }),
        share({ resultId: guest.id }, { token: guest.token! }),
      ]);

      expect(responses.map((r) => r.status).sort(), `round ${round}`).toEqual([200, 201]);
      const [a, b] = (await Promise.all(responses.map(bodyOf))) as { shareToken: string }[];
      expect(a!.shareToken, `round ${round}`).toMatch(UUID);
      expect(b, `round ${round}`).toEqual(a);
      expect(await shareRows(guest.id), `round ${round}`).toEqual([
        { result_id: guest.id, token: a!.shareToken },
      ]);
      // A real race: the two requests held two pooled connections at the same moment.
      overlaps.push(maxActiveClients);
    }
    // A real race, not two requests one after the other: in at least one round both requests
    // held a pooled connection at the same moment. (Round 0 often shows 1: the pool still has
    // a single connection and opens the second one only after the first request is done.)
    expect(Math.max(...overlaps), `connections in use at once, per round: ${overlaps}`).toBe(2);
  });
});

describe("POST /share — AC4 cannot share: one identical 404", () => {
  it("not the owner / no such result (proof sent) → same 404 RESULT_NOT_FOUND body, no row", async () => {
    const bob = await signInAs(BOB);
    const alice = await signInAs(ALICE);
    const open = await insertResult();
    const alices = await insertResult(alice.userId);

    const responses = [
      await share({ resultId: open.id }, { token: crypto.randomUUID() }), // wrong token (a UUID)
      await share({ resultId: open.id }, { token: "not-a-uuid" }), // wrong token (not a UUID)
      await share({ resultId: alices.id }, { jar: bob.jar }), // someone else's (session)
      await share({ resultId: alices.id }, { token: open.token! }), // user-owned, guest proof
      await share({ resultId: crypto.randomUUID() }, { jar: alice.jar }), // no such result
      await share({ resultId: crypto.randomUUID() }, { token: open.token! }), // no such result
    ];

    for (const r of responses) expect(r.status).toBe(404);
    const bodies = await Promise.all(responses.map(bodyOf));
    for (const b of bodies) expect(b).toEqual(NOT_FOUND);
    expect(await shareRows()).toEqual([]);
  });
});

describe("POST /share — AC5 claimed guest result", () => {
  it("after claim, the owner shares with the session: same link as before, still one row", async () => {
    const alice = await signInAs(ALICE);
    const guest = await insertResult();
    const before = (await bodyOf(await share({ resultId: guest.id }, { token: guest.token! }))) as {
      shareToken: string;
    };
    const claimed = await app.request(`/api/results/${guest.id}/claim`, {
      method: "POST",
      headers: { Cookie: alice.jar.header(), "X-Guest-Token": guest.token! },
    });
    expect(claimed.status).toBe(200);

    const res = await share({ resultId: guest.id }, { jar: alice.jar });

    expect(res.status).toBe(200);
    expect(await bodyOf(res)).toEqual({ shareToken: before.shareToken });
    expect(await shareRows(guest.id)).toEqual([{ result_id: guest.id, token: before.shareToken }]);
  });

  it("a claimed result never shared before: the owner shares it with the session → 201", async () => {
    const alice = await signInAs(ALICE);
    const guest = await insertResult();
    await app.request(`/api/results/${guest.id}/claim`, {
      method: "POST",
      headers: { Cookie: alice.jar.header(), "X-Guest-Token": guest.token! },
    });

    const res = await share({ resultId: guest.id }, { jar: alice.jar });

    expect(res.status).toBe(201);
    expect(await shareRows(guest.id)).toHaveLength(1);
  });
});

describe("POST /share — AC8 response shape", () => {
  it("201 and 200 bodies have only shareToken (no user_id, no guest_token)", async () => {
    const alice = await signInAs(ALICE);
    const mine = await insertResult(alice.userId);
    const guest = await insertResult();

    const created = await share({ resultId: guest.id }, { token: guest.token! });
    const again = await share({ resultId: guest.id }, { token: guest.token! });
    const bySession = await share({ resultId: mine.id }, { jar: alice.jar });

    for (const res of [created, again, bySession]) {
      const text = await res.clone().text();
      expect(Object.keys((await bodyOf(res)) as object)).toEqual(["shareToken"]);
      expect(text).not.toContain(guest.token!);
      expect(text).not.toContain(alice.userId);
    }
  });
});

describe("POST /share — AC9 bad input", () => {
  it("resultId missing / not a UUID → 400 INVALID_RESULT_ID, no row", async () => {
    const guest = await insertResult();

    const missing = await share({}, { token: guest.token! });
    const notUuid = await share({ resultId: "not-a-uuid" }, { token: guest.token! });

    for (const r of [missing, notUuid]) {
      expect(r.status).toBe(400);
      expect(await bodyOf(r)).toEqual(BAD_ID);
    }
    expect(await shareRows()).toEqual([]);
  });

  it("no proof / empty X-Guest-Token / unusable session cookie → 400 AUTH_REQUIRED, no row", async () => {
    const guest = await insertResult();

    const responses = [
      await share({ resultId: guest.id }), // no token, no session
      await share({ resultId: guest.id }, { token: "" }), // empty token
      await share({ resultId: guest.id }, { jar: fakeSession() }), // invalid session cookie
    ];

    for (const r of responses) {
      expect(r.status).toBe(400);
      expect(await bodyOf(r)).toEqual(AUTH_REQUIRED);
    }
    expect(await shareRows()).toEqual([]);
  });
});

describe("POST /share — AC9 validation order and malformed body (behaviour locked on purpose)", () => {
  it("empty X-Guest-Token AND bad resultId → 400 AUTH_REQUIRED (zod-openapi checks the header before the body)", async () => {
    const res = await share({ resultId: "not-a-uuid" }, { token: "" });

    expect(res.status).toBe(400);
    expect(await bodyOf(res)).toEqual(AUTH_REQUIRED);
    expect(await shareRows()).toEqual([]);
  });

  it("body is not JSON → 400 in the same shape as POST /test/submit (route code + fixed message)", async () => {
    const guest = await insertResult();

    const res = await app.request("/api/share", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Guest-Token": guest.token! },
      body: "{not json",
    });

    expect(res.status).toBe(400);
    expect(await bodyOf(res)).toEqual(BAD_JSON);
    expect(await shareRows()).toEqual([]);
  });
});

describe("POST /share — OpenAPI", () => {
  it("is documented", () => {
    const doc = app.getOpenAPIDocument(OPENAPI_CONFIG);
    expect(doc.paths?.["/api/share"]?.post).toBeDefined();
  });

  it("declares the same security as GET /results/{resultId} (no token, or the session cookie)", () => {
    const doc = app.getOpenAPIDocument(OPENAPI_CONFIG);
    const expected = doc.paths?.["/api/results/{resultId}"]?.get?.security;
    expect(expected).toEqual([{}, { sessionCookie: [] }]);
    expect(doc.paths?.["/api/share"]?.post?.security).toEqual(expected);
  });
});
