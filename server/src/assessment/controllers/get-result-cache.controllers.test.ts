import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pg from "pg";
import { createApp } from "../../app";
import type { CachePort } from "../../cache/cache-port";
import { createMemoryCache, failingCache, hangingCache } from "../../cache/testing/memory-cache";
import { createDb } from "../../db/client";
import { clearTestData } from "../../db/testing/test-database";
import { testDatabaseUrl } from "../../db/testing/test-db-url";
import { createAuth } from "../../identity/auth";
import {
  ALICE,
  createTestClient,
  type GoogleProfile,
  stubGoogleTokenEndpoint,
  TEST_AUTH_CONFIG,
} from "../../identity/testing/fake-google";
import { getResult } from "../services/get-result.services";

// CACHE-1: GET /results/:resultId caches only the compatibility lists of a type.
// Test Postgres (a *_test database): created, migrated and seeded by src/db/testing/global-setup.ts.
const url = testDatabaseUrl();
const pool = new pg.Pool({ connectionString: url });
const { db, close } = createDb(url);
const auth = createAuth(db, TEST_AUTH_CONFIG);
const appWith = (cache?: CachePort) => createApp(db, auth, cache);
const client = createTestClient(appWith());

const BOB: GoogleProfile = {
  sub: "google-sub-bob-cache",
  email: "bob-cache@example.test",
  name: "Bob",
};
let googleUser: GoogleProfile = ALICE;

const OWNER_TOKEN = "33333333-3333-4333-8333-333333333333";
const OTHER_TOKEN = "44444444-4444-4444-8444-444444444444";
const COMPATIBILITY_ROWS = 80; // whole mbti_type_compatibility table (seed)

const keyOf = (type: string) => `type-compat:v2:${type}`;

async function signInAs(who: GoogleProfile) {
  googleUser = who;
  const { jar } = await client.signIn();
  const { rows } = await pool.query<{ id: string }>(`select id from "user" where email = $1`, [
    who.email,
  ]);
  return { jar, userId: rows[0]!.id };
}

/** Inserts a result owned by `guestToken` (or by a user id when guestToken is null). */
async function insertResult(
  guestToken: string | null,
  mbtiType: string,
  userId: string | null = null,
) {
  const { rows } = await pool.query<{ id: string }>(
    `insert into test_result (user_id, guest_token, mbti_type, matched_character_id,
                              ei_score, sn_score, tf_score, jp_score)
     select $1, $2, c.mbti_type, c.id, 0, 0, 0, 0 from "character" c where c.mbti_type = $3
     returning id`,
    [userId, guestToken, mbtiType],
  );
  return rows[0]!.id;
}

/** GET as a guest (X-Guest-Token) or with a session cookie. */
const get = (
  app: ReturnType<typeof appWith>,
  resultId: string,
  as: { guestToken?: string; cookie?: string },
) => {
  const headers: Record<string, string> = {};
  if (as.guestToken !== undefined) headers["X-Guest-Token"] = as.guestToken;
  if (as.cookie !== undefined) headers.Cookie = as.cookie;
  return app.request(`/api/results/${resultId}`, { headers });
};

/** Compatibility rows of one type, read with raw SQL (independent of the repository). */
async function compatibilityRowsOf(type: string) {
  const { rows } = await pool.query<{ type_code: string; other_type: string; kind: string }>(
    `select type_code, other_type, kind::text as kind from mbti_type_compatibility
     where type_code = $1 order by other_type`,
    [type],
  );
  return rows;
}

async function countCompatibilityRows() {
  const { rows } = await pool.query<{ n: number }>(
    `select count(*)::int as n from mbti_type_compatibility`,
  );
  return rows[0]!.n;
}

beforeEach(async () => {
  await clearTestData(pool);
  googleUser = ALICE;
  stubGoogleTokenEndpoint(() => googleUser);
});

afterEach(async () => {
  vi.restoreAllMocks();
  // Shared reference data: every test must leave the whole table as seeded.
  expect(await countCompatibilityRows()).toBe(COMPATIBILITY_ROWS);
});

afterAll(async () => {
  await clearTestData(pool);
  await pool.end();
  await close();
});

describe("CACHE-1 T1 — contract: same body without cache, on a miss, and on a hit", () => {
  it("the three bodies are identical, and the second cached call really is a hit", async () => {
    const id = await insertResult(OWNER_TOKEN, "ENFP");
    const { cache, calls } = createMemoryCache();
    const cached = appWith(cache);

    const none = await get(appWith(), id, { guestToken: OWNER_TOKEN });
    const miss = await get(cached, id, { guestToken: OWNER_TOKEN });
    const hit = await get(cached, id, { guestToken: OWNER_TOKEN });

    expect([none.status, miss.status, hit.status]).toEqual([200, 200, 200]);
    const [noneBody, missBody, hitBody] = [await none.json(), await miss.json(), await hit.json()];
    expect(missBody).toEqual(noneBody);
    expect(hitBody).toEqual(noneBody);
    expect(Object.keys(hitBody).sort()).toEqual(Object.keys(noneBody).sort());

    // Miss = get then set of the type's key; hit = one get, no set.
    expect(calls.map((c) => `${c.op} ${c.key}`)).toEqual([
      `get ${keyOf("ENFP")}`,
      `set ${keyOf("ENFP")}`,
      `get ${keyOf("ENFP")}`,
    ]);
    const set = calls[1];
    expect(set?.op === "set" && set.ttlSeconds).toBe(86_400);
  });
});

describe("CACHE-1 T2 — a hit does not read compatibility from the database", () => {
  it("after the DB rows of the type are removed, the cached app still returns the old lists", async () => {
    const type = "ISTJ";
    const id = await insertResult(OWNER_TOKEN, type);
    const { cache } = createMemoryCache();
    const cached = appWith(cache);

    const first = await (await get(cached, id, { guestToken: OWNER_TOKEN })).json(); // miss → stored
    expect(first.compatibleTypes.length).toBeGreaterThan(0);
    expect(first.challengingTypes.length).toBeGreaterThan(0);

    const saved = await compatibilityRowsOf(type);
    expect(saved.length).toBeGreaterThan(0);
    try {
      await pool.query(`delete from mbti_type_compatibility where type_code = $1`, [type]);

      // Control: the DB really changed (no cache → empty lists now).
      const uncached = await (await get(appWith(), id, { guestToken: OWNER_TOKEN })).json();
      expect(uncached.compatibleTypes).toEqual([]);
      expect(uncached.challengingTypes).toEqual([]);

      const second = await (await get(cached, id, { guestToken: OWNER_TOKEN })).json(); // hit
      expect(second).toEqual(first);
    } finally {
      for (const r of saved) {
        await pool.query(
          `insert into mbti_type_compatibility (type_code, other_type, kind)
           values ($1, $2, $3::compatibility_kind)`,
          [r.type_code, r.other_type, r.kind],
        );
      }
    }
    expect(await compatibilityRowsOf(type)).toEqual(saved);
    expect(await countCompatibilityRows()).toBe(COMPATIBILITY_ROWS);
  });
});

describe("CACHE-1 T3/T4 — fail-open: a broken or slow cache never breaks the request", () => {
  it("T3: get and set both throw → 200 with the same body as without cache", async () => {
    const id = await insertResult(OWNER_TOKEN, "ENFP");
    const expected = await (await get(appWith(), id, { guestToken: OWNER_TOKEN })).json();

    const res = await get(appWith(failingCache()), id, { guestToken: OWNER_TOKEN });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(expected);
  });

  it("T4: get and set never settle → 200 from the database (default timeout)", async () => {
    const id = await insertResult(OWNER_TOKEN, "ENFP");
    const expected = await (await get(appWith(), id, { guestToken: OWNER_TOKEN })).json();

    const res = await get(appWith(hangingCache()), id, { guestToken: OWNER_TOKEN });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(expected);
  });

  it("T4: get and set never settle → the service returns the DB result with a short timeout", async () => {
    const id = await insertResult(OWNER_TOKEN, "ENFP");
    const expected = await getResult(db, id, { guestToken: OWNER_TOKEN });

    const result = await getResult(db, id, { guestToken: OWNER_TOKEN }, hangingCache(), 20);

    expect(result).toEqual(expected);
  });
});

describe("CACHE-1 T5 — a bad cached value is a miss and gets overwritten", () => {
  it.each([
    ["broken JSON", "{not json"],
    ["wrong shape (object)", JSON.stringify({ compatible: ["INFJ"] })],
    ["wrong shape (fields)", JSON.stringify([{ other: "INFJ", kind: "compatible" }])],
    ["wrong kind", JSON.stringify([{ otherType: "INFJ", kind: "friend" }])],
  ])("%s → correct response, cache rewritten with a valid value", async (_, bad) => {
    const id = await insertResult(OWNER_TOKEN, "ENFP");
    const expected = await (await get(appWith(), id, { guestToken: OWNER_TOKEN })).json();
    const { cache, store } = createMemoryCache();
    store.set(keyOf("ENFP"), bad);

    const res = await get(appWith(cache), id, { guestToken: OWNER_TOKEN });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(expected);
    const rewritten = store.get(keyOf("ENFP"));
    expect(rewritten).not.toBe(bad);
    const dbRows = await compatibilityRowsOf("ENFP");
    expect(JSON.parse(rewritten ?? "null")).toEqual(
      dbRows.map((r) => ({ otherType: r.other_type, kind: r.kind })),
    );
  });
});

describe("CACHE-1 T6 — no user data in cache keys or values", () => {
  it("after a guest request and a signed-in request, no key or value holds an id or token", async () => {
    const alice = await signInAs(ALICE);
    const guestId = await insertResult(OWNER_TOKEN, "ENFP");
    const userResultId = await insertResult(null, "INTJ", alice.userId);
    const { cache, store, calls } = createMemoryCache();
    const cached = appWith(cache);

    expect((await get(cached, guestId, { guestToken: OWNER_TOKEN })).status).toBe(200);
    expect((await get(cached, userResultId, { cookie: alice.jar.header() })).status).toBe(200);

    // Control: the cache really was used for both types.
    expect([...store.keys()].sort()).toEqual([keyOf("ENFP"), keyOf("INTJ")]);
    const everything = [
      ...[...store.entries()].flat(),
      ...calls.map((c) => JSON.stringify(c)),
    ].join("\n");
    for (const secret of [guestId, userResultId, OWNER_TOKEN, alice.userId]) {
      expect(everything).not.toContain(secret);
    }
    for (const key of store.keys()) expect(key).toMatch(/^type-compat:v2:[EI][SN][TF][JP]$/);
  });
});

describe("CACHE-1 T8 — ownership comes first: a 404 never touches the cache", () => {
  it("control: the owner's request does use the cache", async () => {
    const id = await insertResult(OWNER_TOKEN, "ENFP");
    const { cache, calls } = createMemoryCache();
    expect((await get(appWith(cache), id, { guestToken: OWNER_TOKEN })).status).toBe(200);
    expect(calls.length).toBeGreaterThan(0);
  });

  it("another guest's token → 404, zero cache calls", async () => {
    const id = await insertResult(OWNER_TOKEN, "ENFP");
    const { cache, calls } = createMemoryCache();
    expect((await get(appWith(cache), id, { guestToken: OTHER_TOKEN })).status).toBe(404);
    expect(calls).toEqual([]);
  });

  it("user B reading user A's result → 404, zero cache calls", async () => {
    const alice = await signInAs(ALICE);
    const bob = await signInAs(BOB);
    const id = await insertResult(null, "ENFP", alice.userId);
    const { cache, calls } = createMemoryCache();
    expect((await get(appWith(cache), id, { cookie: bob.jar.header() })).status).toBe(404);
    expect(calls).toEqual([]);
  });

  it("a result that does not exist → 404, zero cache calls", async () => {
    const { cache, calls } = createMemoryCache();
    const res = await get(appWith(cache), crypto.randomUUID(), { guestToken: OWNER_TOKEN });
    expect(res.status).toBe(404);
    expect(calls).toEqual([]);
  });
});

/** Races `work` against a deadline; resolves with DEADLINE if `work` is not done by then. */
const DEADLINE = Symbol("deadline");
async function within<T>(work: Promise<T>, ms: number): Promise<T | typeof DEADLINE> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<typeof DEADLINE>((resolve) => {
    timer = setTimeout(() => resolve(DEADLINE), ms);
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

describe("CACHE-1 T4 (fast fail) — a hanging cache is cut by the timeout, well before a deadline", () => {
  // Without the timeout race these fail at the deadline (1–2 s), not at vitest's 5 s timeout.
  it("service, 20 ms timeout: DB result within 1 s", async () => {
    const id = await insertResult(OWNER_TOKEN, "ENFP");
    const expected = await getResult(db, id, { guestToken: OWNER_TOKEN });

    const result = await within(
      getResult(db, id, { guestToken: OWNER_TOKEN }, hangingCache(), 20),
      1_000,
    );

    expect(result).not.toBe(DEADLINE);
    expect(result).toEqual(expected);
  });

  it("HTTP, default timeout (get + set ≈ 600 ms): 200 within 2 s", async () => {
    const id = await insertResult(OWNER_TOKEN, "ENFP");
    const expected = await (await get(appWith(), id, { guestToken: OWNER_TOKEN })).json();

    const res = await within(
      Promise.resolve(get(appWith(hangingCache()), id, { guestToken: OWNER_TOKEN })),
      2_000,
    );

    expect(res).not.toBe(DEADLINE);
    if (res === DEADLINE) return;
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(expected);
  });
});

/**
 * Runs `work` with ONLY our unhandledRejection listener installed (vitest's own listeners
 * are put back in `finally`), then waits `settleMs` so late rejections can surface.
 */
async function watchUnhandledRejections<T>(work: () => Promise<T>, settleMs: number) {
  const seen: unknown[] = [];
  const listener = (reason: unknown) => {
    seen.push(reason);
  };
  const others = process.listeners("unhandledRejection");
  process.removeAllListeners("unhandledRejection");
  process.on("unhandledRejection", listener);
  try {
    const value = await work();
    await new Promise((resolve) => setTimeout(resolve, settleMs));
    return { value, seen };
  } finally {
    process.off("unhandledRejection", listener);
    for (const other of others) process.on("unhandledRejection", other);
  }
}

describe("CACHE-1 T10 — a get that rejects AFTER the timeout leaves no unhandled rejection", () => {
  it("positive control: a rejection nobody handles does reach the listener", async () => {
    const { seen } = await watchUnhandledRejections(async () => {
      void Promise.reject(new Error("unhandled on purpose (T10 control)"));
    }, 50);
    expect(seen).toHaveLength(1);
    expect(String(seen[0])).toContain("T10 control");
  });

  it("get times out (300 ms), rejects at 400 ms → 200 with the no-cache body, nothing unhandled", async () => {
    const id = await insertResult(OWNER_TOKEN, "ENFP");
    const expected = await (await get(appWith(), id, { guestToken: OWNER_TOKEN })).json();
    let rejected = false;
    const lateRejecting: CachePort = {
      get: () =>
        new Promise<string | null>((_, reject) =>
          setTimeout(() => {
            rejected = true;
            reject(new Error("late cache failure (T10)"));
          }, 400),
        ),
      set: async () => {},
    };

    const { value: res, seen } = await watchUnhandledRejections(
      async () => get(appWith(lateRejecting), id, { guestToken: OWNER_TOKEN }),
      250,
    );

    expect(rejected).toBe(true); // the late rejection really happened inside the watch window
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(expected);
    expect(seen).toEqual([]);
  });
});
