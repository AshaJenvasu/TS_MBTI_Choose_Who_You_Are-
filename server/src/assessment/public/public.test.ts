import pg from "pg";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../app";
import { createDb } from "../../db/client";
import { clearTestData } from "../../db/testing/test-database";
import { testDatabaseUrl } from "../../db/testing/test-db-url";
import { createAuth } from "../../identity/auth";
import {
  ALICE,
  CookieJar,
  createTestClient,
  type GoogleProfile,
  stubGoogleTokenEndpoint,
  TEST_AUTH_CONFIG,
} from "../../identity/testing/fake-google";
import { CHARACTERS, MBTI_TYPES } from "../repositories/seed-data";
import * as publicApi from "./index";
import {
  createViewerReader,
  findOwnedResult,
  findResultAfterShareTokenCheck,
  findTypePairFacts,
  type ShareVerifiedResultId,
} from "./index";

/** The only cast in this file: a test stands in for share_link lookup (findResultIdByToken). */
const asShareVerified = (resultId: string) => resultId as ShareVerifiedResultId;

// S1 AC10: Assessment's published API for Sharing (src/assessment/public/).
// Test Postgres (a *_test database): created, migrated and seeded by src/db/testing/global-setup.ts.
const url = testDatabaseUrl();
const pool = new pg.Pool({ connectionString: url });
const { db, close } = createDb(url);
const auth = createAuth(db, TEST_AUTH_CONFIG);
const client = createTestClient(createApp(db, auth));

const BOB: GoogleProfile = {
  sub: "google-sub-bob-pub",
  email: "bob-pub@example.test",
  name: "Bob",
};

beforeEach(async () => {
  await clearTestData(pool);
});

afterAll(async () => {
  await clearTestData(pool);
  await pool.end();
  await close();
});

async function signInAs(who: GoogleProfile) {
  stubGoogleTokenEndpoint(() => who);
  const { jar } = await client.signIn();
  vi.restoreAllMocks();
  const { rows } = await pool.query<{ id: string }>(`select id from "user" where email = $1`, [
    who.email,
  ]);
  return { jar, userId: rows[0]!.id };
}

/** A result owned by a guest token (userId null) or by a user. */
async function insertResult(userId: string | null) {
  const { rows } = await pool.query<{ id: string; guest_token: string | null }>(
    `insert into test_result (user_id, guest_token, mbti_type, matched_character_id,
                              ei_score, sn_score, tf_score, jp_score)
     select $1, case when $1::text is null then gen_random_uuid() end, c.mbti_type, c.id, 0, 0, 0, 0
       from "character" c where c.mbti_type = 'ENFP'
     returning id, guest_token`,
    [userId],
  );
  return rows[0]!;
}

describe("assessment public — S1 AC10 + S2 + S3 exports exactly what Sharing needs", () => {
  it("findOwnedResult, createViewerReader, testResult (FK only), findResultAfterShareTokenCheck (S2), findTypePairFacts (S3), nothing else", () => {
    expect(Object.keys(publicApi).sort()).toEqual([
      "Character", // SHAPE-1: the shared Zod pieces Sharing's share-view response points at
      "House",
      "createViewerReader",
      "findOwnedResult",
      "findResultAfterShareTokenCheck",
      "findTypePairFacts",
      "testResult",
    ]);
  });
});

describe("assessment public — AC10 findOwnedResult (wraps isOwner)", () => {
  it("returns { id, mbtiType } to the owner: guest token or user (S3 needs myType)", async () => {
    const alice = await signInAs(ALICE);
    const guest = await insertResult(null);
    const mine = await insertResult(alice.userId);

    expect(await findOwnedResult(db, guest.id, { guestToken: guest.guest_token! })).toEqual({
      id: guest.id,
      mbtiType: "ENFP",
    });
    expect(await findOwnedResult(db, mine.id, { userId: alice.userId })).toEqual({
      id: mine.id,
      mbtiType: "ENFP",
    });
  });

  it("not the owner / no such result → undefined (no way to tell them apart)", async () => {
    const alice = await signInAs(ALICE);
    const bob = await signInAs(BOB);
    const guest = await insertResult(null);
    const alices = await insertResult(alice.userId);

    const cases = [
      findOwnedResult(db, guest.id, { guestToken: crypto.randomUUID() }), // wrong token
      findOwnedResult(db, alices.id, { userId: bob.userId }), // someone else's
      findOwnedResult(db, alices.id, { guestToken: crypto.randomUUID() }), // user-owned, token viewer
      findOwnedResult(db, crypto.randomUUID(), { userId: alice.userId }), // no such result
    ];
    for (const found of await Promise.all(cases)) expect(found).toBeUndefined();
  });
});

describe("assessment public — AC10 createViewerReader (same logic as GET /results/:resultId)", () => {
  const read = createViewerReader(auth);
  const headersOf = (jar?: CookieJar) => new Headers(jar ? { Cookie: jar.header() } : {});

  it("guest token first, even with a valid session", async () => {
    const alice = await signInAs(ALICE);
    expect(await read({ guestToken: "some-token", headers: headersOf(alice.jar) })).toEqual({
      guestToken: "some-token",
    });
  });

  it("no guest token + valid session → the session user", async () => {
    const alice = await signInAs(ALICE);
    expect(await read({ guestToken: undefined, headers: headersOf(alice.jar) })).toEqual({
      userId: alice.userId,
    });
  });

  it("no guest token and no valid session → null", async () => {
    const forged = new CookieJar();
    forged.set("better-auth.session_token", "not-a-real-token.not-a-real-signature");
    expect(await read({ guestToken: undefined, headers: headersOf() })).toBeNull();
    expect(await read({ guestToken: undefined, headers: headersOf(forged) })).toBeNull();
  });
});

describe("assessment public — S2 findResultAfterShareTokenCheck (no owner check, view fields only)", () => {
  it("returns exactly mbtiType, character { name, imageUrl, tagline, body }, house, goldenPair", async () => {
    const alice = await signInAs(ALICE);
    const mine = await insertResult(alice.userId);

    const found = await findResultAfterShareTokenCheck(db, asShareVerified(mine.id));

    // Expected values come from the seed (one source); the wording itself is pinned by
    // assessment/repositories/content-lock.test.ts.
    const enfpType = MBTI_TYPES.find((t) => t.typeCode === "ENFP")!;
    const enfpCharacter = CHARACTERS.find((c) => c.mbtiType === "ENFP")!;
    // SHAPE-1: the description is already split into tagline + body here (the one place for
    // the share view); the test splits the seed text itself.
    const [tagline, ...rest] = enfpCharacter.description.split("\n\n");
    expect(found).toEqual({
      mbtiType: "ENFP",
      character: {
        name: enfpCharacter.name,
        imageUrl: enfpCharacter.imageUrl,
        tagline,
        body: rest.join("\n\n"),
      },
      house: enfpType.house,
      goldenPair: enfpType.goldenPairType,
    });
    // Nothing about the owner, the row id, the scores or the date, even before the ACL.
    expect(Object.keys(found ?? {}).sort()).toEqual([
      "character",
      "goldenPair",
      "house",
      "mbtiType",
    ]);
    expect(Object.keys(found?.character ?? {}).sort()).toEqual([
      "body",
      "imageUrl",
      "name",
      "tagline",
    ]);
  });

  it("no such result → undefined", async () => {
    expect(
      await findResultAfterShareTokenCheck(db, asShareVerified(crypto.randomUUID())),
    ).toBeUndefined();
  });
});

describe("assessment public — S3 findTypePairFacts (reference data of the test database)", () => {
  it.each([
    ["golden pair, no table row", "ENFP", "INFJ", { goldenPair: "INFJ", kind: null }],
    ["compatible row (silver pair)", "ENFP", "INTJ", { goldenPair: "INFJ", kind: "compatible" }],
    ["old compatible pair, now no row", "ENFP", "INFP", { goldenPair: "INFJ", kind: null }],
    ["challenging row", "ENFP", "ISTJ", { goldenPair: "INFJ", kind: "challenging" }],
    ["no row (neutral)", "ENFP", "ENTP", { goldenPair: "INFJ", kind: null }],
    ["same type, no row", "ENFP", "ENFP", { goldenPair: "INFJ", kind: null }],
    ["the other direction", "ISTJ", "ENFP", { goldenPair: "ESTP", kind: "challenging" }],
  ])("%s: (%s, %s)", async (_name, myType, theirType, expected) => {
    expect(await findTypePairFacts(db, myType, theirType)).toEqual(expected);
  });

  it("unknown type → undefined", async () => {
    expect(await findTypePairFacts(db, "XXXX", "ENFP")).toBeUndefined();
  });
});
