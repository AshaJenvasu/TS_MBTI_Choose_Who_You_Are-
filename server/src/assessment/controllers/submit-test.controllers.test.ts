import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pg from "pg";
import { clearTestData } from "../../db/testing/test-database";
import { testDatabaseUrl } from "../../db/testing/test-db-url";
import { createApp, OPENAPI_CONFIG } from "../../app";
import { createDb } from "../../db/client";
import { createAuth } from "../../identity/auth";
import {
  ALICE,
  CookieJar,
  createTestClient,
  type GoogleProfile,
  stubGoogleTokenEndpoint,
  TEST_AUTH_CONFIG,
} from "../../identity/testing/fake-google";
import { MAX_NET_SCORE } from "../services/breakdown";
import { QUESTIONS } from "../services/question-bank";

// Test Postgres (a *_test database): created, migrated and seeded by src/db/testing/global-setup.ts.
const url = testDatabaseUrl();
const pool = new pg.Pool({ connectionString: url });
const { db, close } = createDb(url);
const auth = createAuth(db, TEST_AUTH_CONFIG);
const app = createApp(db, auth);
const client = createTestClient(app);

const BOB: GoogleProfile = { sub: "google-sub-bob", email: "bob@example.test", name: "Bob" };
let googleUser: GoogleProfile = ALICE;

/** Signs in as `who` through the real (fake-Google) flow; returns the jar and user id. */
async function signInAs(who: GoogleProfile) {
  googleUser = who;
  const { jar } = await client.signIn();
  const { rows } = await pool.query<{ id: string }>(`select id from "user" where email = $1`, [
    who.email,
  ]);
  return { jar, userId: rows[0]!.id };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Answers that push every axis toward `type`: lean right the most (5) on items whose
 * pole (the right side) is in the type, left the most (1) on the rest. Both add +2 toward the type.
 */
const answersFor = (type: string) =>
  QUESTIONS.map((q) => ({
    questionId: q.id,
    value: type.includes(q.pole) ? 5 : 1,
  }));

const ENFP_ANSWERS = answersFor("ENFP");
const ISTJ_ANSWERS = answersFor("ISTJ");

const submit = (body: unknown, extraHeaders: Record<string, string> = {}) =>
  app.request("/api/test/submit", {
    method: "POST",
    headers: { "content-type": "application/json", ...extraHeaders },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const countResults = async () =>
  (await pool.query<{ n: number }>(`select count(*)::int as n from test_result`)).rows[0]!.n;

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

describe("POST /test/submit — AC1 guest submit succeeds", () => {
  it("returns 201 with guestToken and the full result shape", async () => {
    const res = await submit({ answers: ENFP_ANSWERS });
    expect(res.status).toBe(201);

    const body = await res.json();
    expect(Object.keys(body).sort()).toEqual([
      "breakdown",
      "character",
      "goldenPair",
      "guestToken",
      "house",
      "mbtiType",
      "resultId",
    ]);
    expect(body.resultId).toMatch(UUID);
    expect(body.guestToken).toMatch(UUID);
    expect(body.mbtiType).toBe("ENFP");
    expect(body.goldenPair).toBe("INFJ");
    // SHAPE-1: house is top level (not inside character); the character has tagline + body
    // instead of one description; goldenPairType is gone.
    expect(body).not.toHaveProperty("goldenPairType");
    expect(body.character).not.toHaveProperty("house");
    expect(body.character).not.toHaveProperty("description");
    expect(Object.keys(body.character).sort()).toEqual(["body", "imageUrl", "name", "tagline"]);
  });

  it("returns the character stored for that type in the reference data", async () => {
    const body = await (await submit({ answers: ENFP_ANSWERS })).json();
    const { rows } = await pool.query(
      `select c.name, i.house, c.image_url, c.description
       from "character" c join mbti_type_info i on i.type_code = c.mbti_type
       where c.mbti_type = 'ENFP'`,
    );
    // The test splits the stored "<tagline>\n\n<body>" itself (independent of the service).
    const [tagline, ...rest] = (rows[0].description as string).split("\n\n");
    expect(body.character).toEqual({
      name: rows[0].name,
      imageUrl: rows[0].image_url,
      tagline,
      body: rest.join("\n\n"),
    });
    expect(body.house).toBe(rows[0].house);
  });

  it("records exactly one TestResult as a guest row", async () => {
    const body = await (await submit({ answers: ENFP_ANSWERS })).json();
    expect(await countResults()).toBe(1);

    const { rows } = await pool.query(
      `select r.id, r.user_id, r.guest_token, r.mbti_type, r.created_at,
              c.mbti_type as char_type
       from test_result r
       join "character" c on c.id = r.matched_character_id`,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(body.resultId);
    expect(rows[0].user_id).toBeNull();
    expect(rows[0].guest_token).toBe(body.guestToken);
    expect(rows[0].mbti_type).toBe("ENFP");
    expect(rows[0].char_type).toBe("ENFP");
    expect(rows[0].created_at).toBeInstanceOf(Date);
  });

  it("accepts the 36 answers in any order", async () => {
    const body = await (await submit({ answers: [...ENFP_ANSWERS].reverse() })).json();
    expect(body.mbtiType).toBe("ENFP");
  });
});

const storedOwner = async (resultId: string) =>
  (
    await pool.query<{ user_id: string | null; guest_token: string | null }>(
      `select user_id, guest_token from test_result where id = $1`,
      [resultId],
    )
  ).rows[0]!;

describe("POST /test/submit — AC2 logged-in submit (Epic 2 A3)", () => {
  it("returns guestToken null and stores the session user's id (no guest token)", async () => {
    const alice = await signInAs(ALICE);

    const res = await submit({ answers: ENFP_ANSWERS }, { Cookie: alice.jar.header() });

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.guestToken).toBeNull();
    expect(body.resultId).toMatch(UUID);
    expect(body.mbtiType).toBe("ENFP");
    expect(await countResults()).toBe(1);
    expect(await storedOwner(body.resultId)).toEqual({
      user_id: alice.userId,
      guest_token: null,
    });
  });

  it("a user id sent by the client is ignored: the session decides (BOLA)", async () => {
    const bob = await signInAs(BOB);
    const alice = await signInAs(ALICE);

    const res = await submit(
      { answers: ENFP_ANSWERS, userId: bob.userId, user_id: bob.userId },
      { Cookie: alice.jar.header(), "X-User-Id": bob.userId },
    );

    expect(res.status).toBe(201);
    const { resultId } = await res.json();
    expect((await storedOwner(resultId)).user_id).toBe(alice.userId);
  });

  it("a guest cannot claim a user id: without a session it is still a guest row", async () => {
    const bob = await signInAs(BOB);

    const res = await submit(
      { answers: ENFP_ANSWERS, userId: bob.userId },
      { "X-User-Id": bob.userId },
    );

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.guestToken).toMatch(UUID);
    expect(await storedOwner(body.resultId)).toEqual({
      user_id: null,
      guest_token: body.guestToken,
    });
  });
});

describe("POST /test/submit — guest regression with auth enabled", () => {
  it("an invalid session cookie is treated as a guest, never a 401", async () => {
    const jar = new CookieJar();
    jar.set("better-auth.session_token", "not-a-real-token.not-a-real-signature");

    const res = await submit({ answers: ENFP_ANSWERS }, { Cookie: jar.header() });

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.guestToken).toMatch(UUID);
    expect(await storedOwner(body.resultId)).toEqual({
      user_id: null,
      guest_token: body.guestToken,
    });
  });
});

describe("POST /test/submit — AC3 invalid answers", () => {
  const valid = ENFP_ANSWERS;
  const withFirst = (patch: object) => [{ ...valid[0], ...patch }, ...valid.slice(1)];

  const cases: Array<[string, unknown]> = [
    ["fewer than 36 answers", { answers: valid.slice(0, 35) }],
    ["more than 36 answers", { answers: [...valid, { questionId: 1, value: 3 }] }],
    ["empty answers", { answers: [] }],
    [
      "duplicate questionId (36 items, id 36 replaced by id 1)",
      { answers: [...valid.slice(0, 35), { questionId: 1, value: 3 }] },
    ],
    [
      "questionId not in QUESTIONS (37)",
      { answers: [...valid.slice(0, 35), { questionId: 37, value: 3 }] },
    ],
    ["questionId 0", { answers: withFirst({ questionId: 0 }) }],
    ["non-integer questionId", { answers: withFirst({ questionId: 1.5 }) }],
    ["value below 1", { answers: withFirst({ value: 0 }) }],
    ["value above 5", { answers: withFirst({ value: 6 }) }],
    ["non-integer value", { answers: withFirst({ value: 3.5 }) }],
    ["string value", { answers: withFirst({ value: "5" }) }],
    ["missing value", { answers: withFirst({ value: undefined }) }],
    ["old format: plain numbers", { answers: Array<number>(36).fill(3) }],
    ["answers missing", {}],
    ["answers not an array", { answers: "nope" }],
    ["malformed JSON", "{ not json"],
  ];

  it.each(cases)("%s → 400 INVALID_ANSWERS and no row saved", async (_n, body) => {
    const res = await submit(body);
    expect(res.status).toBe(400);

    const json = await res.json();
    expect(json.error.code).toBe("INVALID_ANSWERS");
    expect(typeof json.error.message).toBe("string");
    expect(json.error.message.length).toBeGreaterThan(0);
    expect(Object.keys(json)).toEqual(["error"]);
    expect(await countResults()).toBe(0);
  });
});

describe("POST /test/submit — AC4 deterministic result", () => {
  it("same answers twice → same type and character, but separate results/tokens", async () => {
    const a = await (await submit({ answers: ISTJ_ANSWERS })).json();
    const b = await (await submit({ answers: ISTJ_ANSWERS })).json();

    expect(a.mbtiType).toBe("ISTJ");
    expect(b.mbtiType).toBe(a.mbtiType);
    expect(b.character).toEqual(a.character);
    expect(b.goldenPair).toBe(a.goldenPair);
    expect(b.house).toBe(a.house);

    expect(b.resultId).not.toBe(a.resultId);
    expect(b.guestToken).not.toBe(a.guestToken);
    expect(await countResults()).toBe(2);
  });

  it("different answers → different character", async () => {
    const a = await (await submit({ answers: ENFP_ANSWERS })).json();
    const b = await (await submit({ answers: ISTJ_ANSWERS })).json();
    expect(a.character.name).not.toBe(b.character.name);
  });
});

describe("OpenAPI document", () => {
  const doc = app.getOpenAPIDocument(OPENAPI_CONFIG);

  it("describes POST /test/submit", () => {
    expect(doc.paths["/api/test/submit"]?.post).toBeDefined();
  });

  it("documents the 36 { questionId, value } answers", () => {
    const schemas = doc.components?.schemas as Record<string, any>;
    const answers = schemas.SubmitTestRequest.properties.answers;
    expect(answers.minItems).toBe(36);
    expect(answers.maxItems).toBe(36);
    expect(Object.keys(answers.items.properties).sort()).toEqual(["questionId", "value"]);
    expect(answers.items.properties.value.minimum).toBe(1);
    expect(answers.items.properties.value.maximum).toBe(5);
  });

  it("gives docs UIs (Scalar) a valid example body: 36 unique ids, accepted by the API", async () => {
    const schemas = doc.components?.schemas as Record<string, any>;
    const example = schemas.SubmitTestRequest.properties.answers.example;

    expect(example).toHaveLength(36);
    expect(example.map((a: any) => a.questionId)).toEqual(QUESTIONS.map((q) => q.id));

    const res = await submit({ answers: example });
    expect(res.status).toBe(201);
    // The comment next to EXAMPLE_VALUES says which type it scores.
    expect((await res.json()).mbtiType).toBe("ISFP");
  });

  it("documents the error shape { error: { code, message } }", () => {
    const schemas = doc.components?.schemas as Record<string, any>;
    const error = schemas.InvalidAnswersResponse.properties.error;
    expect(Object.keys(error.properties).sort()).toEqual(["code", "message"]);
  });

  it("documents the 500 response with the shared INTERNAL_SERVER_ERROR shape", () => {
    const responses = doc.paths["/api/test/submit"]!.post!.responses as Record<string, any>;
    expect(Object.keys(responses).sort()).toEqual(["201", "400", "413", "415", "500"]);
    expect(responses["500"].content["application/json"].schema.$ref).toBe(
      "#/components/schemas/InternalServerErrorResponse",
    );

    const schemas = doc.components?.schemas as Record<string, any>;
    const error = schemas.InternalServerErrorResponse.properties.error;
    expect(Object.keys(error.properties).sort()).toEqual(["code", "message"]);
    expect(error.properties.code.enum).toEqual(["INTERNAL_SERVER_ERROR"]);
    expect(error.properties.message.type).toBe("string");
    expect(schemas.InternalServerErrorResponse.required).toEqual(["error"]);
  });
});

// ---------------------------------------------------------------------------
// Ticket 5 — percentage breakdown
// ---------------------------------------------------------------------------

/**
 * Hand-computed set (same as scoring.test.ts "set 4"): net { EI: 10, SN: -8, TF: 7, JP: 6 } → ENTJ.
 * % of first letter = 50 + round-half-away-from-50(net / 36 * 100):
 *   EI +10 → 50 + 27.78 → 78    SN  -8 → 50 - 22.22 → 28    TF  +7 → 50 + 19.44 → 69    JP  +6 → 50 + 16.67 → 67
 */
const ENTJ_HAND_SET = [
  [1, 5, 2, 4, 3, 4, 3, 5, 2],
  [5, 1, 4, 2, 3, 2, 4, 3, 3],
  [2, 4, 3, 5, 1, 3, 4, 4, 2],
  [3, 5, 2, 4, 4, 3, 1, 4, 3],
]
  .flat()
  .map((value, i) => ({ questionId: i + 1, value }));
const ENTJ_HAND_NET = { ei_score: 10, sn_score: -8, tf_score: 7, jp_score: 6 };
const ENTJ_HAND_BREAKDOWN = { ei: 78, sn: 28, tf: 69, jp: 67 };

const storedScores = async (resultId: string) =>
  (
    await pool.query(
      `select ei_score, sn_score, tf_score, jp_score from test_result where id = $1`,
      [resultId],
    )
  ).rows[0];

describe("Ticket 5 — AC1 submit returns the % breakdown", () => {
  it("breakdown matches the hand-computed % of each first letter", async () => {
    const res = await submit({ answers: ENTJ_HAND_SET });
    expect(res.status).toBe(201);
    const body = await res.json();

    expect(body.mbtiType).toBe("ENTJ");
    expect(body.breakdown).toEqual(ENTJ_HAND_BREAKDOWN);
  });

  it("extreme answers give 0/100 on every axis, as integers", async () => {
    const enfp = await (await submit({ answers: ENFP_ANSWERS })).json();
    const istj = await (await submit({ answers: ISTJ_ANSWERS })).json();

    // ENFP: E fully (100), N fully (S 0), F fully (T 0), P fully (J 0).
    expect(enfp.breakdown).toEqual({ ei: 100, sn: 0, tf: 0, jp: 0 });
    expect(istj.breakdown).toEqual({ ei: 0, sn: 100, tf: 100, jp: 100 });
  });
});

describe("Ticket 5 — AC2 net scores are stored", () => {
  it("the 4 columns hold exactly the net scores of the answers", async () => {
    const { resultId } = await (await submit({ answers: ENTJ_HAND_SET })).json();

    expect(await storedScores(resultId)).toEqual(ENTJ_HAND_NET);
  });

  it("extremes are stored as ±18", async () => {
    const { resultId } = await (await submit({ answers: ENFP_ANSWERS })).json();

    expect(await storedScores(resultId)).toEqual({
      ei_score: 18,
      sn_score: -18,
      tf_score: -18,
      jp_score: -18,
    });
  });

  it("columns are NOT NULL and CHECK-limited to -MAX_NET_SCORE..+MAX_NET_SCORE in the DB itself", async () => {
    const insert = (scores: [number | null, number, number, number]) =>
      pool.query(
        `insert into test_result (guest_token, mbti_type, matched_character_id,
                                  ei_score, sn_score, tf_score, jp_score)
         select gen_random_uuid(), c.mbti_type, c.id, $1, $2, $3, $4
           from "character" c where c.mbti_type = 'ENFP'`,
        scores,
      );

    // CONTENT-3: the DB range must follow MAX_NET_SCORE, or a real extreme answer set
    // (every axis at ±MAX_NET_SCORE) could not be saved.
    await expect(insert([MAX_NET_SCORE + 1, 0, 0, 0])).rejects.toMatchObject({
      code: "23514",
      constraint: "test_result_ei_score_range",
    });
    await expect(insert([-(MAX_NET_SCORE + 1), 0, 0, 0])).rejects.toMatchObject({
      code: "23514",
      constraint: "test_result_ei_score_range",
    });
    for (const [column, scores] of [
      ["sn", [0, MAX_NET_SCORE + 1, 0, 0]],
      ["tf", [0, 0, MAX_NET_SCORE + 1, 0]],
      ["jp", [0, 0, 0, MAX_NET_SCORE + 1]],
    ] as const) {
      await expect(insert([...scores])).rejects.toMatchObject({
        code: "23514",
        constraint: `test_result_${column}_score_range`,
      });
    }
    await expect(insert([null, 0, 0, 0])).rejects.toMatchObject({
      code: "23502",
      column: "ei_score",
    });
    await expect(
      insert([MAX_NET_SCORE, -MAX_NET_SCORE, MAX_NET_SCORE, -MAX_NET_SCORE]),
    ).resolves.toMatchObject({ rowCount: 1 });
  });
});

describe("Ticket 5 — AC3 GET /results/:resultId shows the same breakdown later", () => {
  it("detail breakdown equals the submit breakdown exactly", async () => {
    const submitted = await (await submit({ answers: ENTJ_HAND_SET })).json();

    const res = await app.request(`/api/results/${submitted.resultId}`, {
      headers: { "X-Guest-Token": submitted.guestToken },
    });

    expect(res.status).toBe(200);
    const detail = await res.json();
    expect(detail.breakdown).toEqual(submitted.breakdown);
    expect(detail.breakdown).toEqual(ENTJ_HAND_BREAKDOWN);
  });

  it("detail is computed from the stored columns (changing them changes the breakdown)", async () => {
    const submitted = await (await submit({ answers: ENTJ_HAND_SET })).json();
    await pool.query(
      `update test_result set ei_score = -3, sn_score = 3, tf_score = 0, jp_score = -12 where id = $1`,
      [submitted.resultId],
    );

    const detail = await (
      await app.request(`/api/results/${submitted.resultId}`, {
        headers: { "X-Guest-Token": submitted.guestToken },
      })
    ).json();

    expect(detail.breakdown).toEqual({ ei: 42, sn: 58, tf: 50, jp: 17 });
  });
});

describe("Ticket 5 — OpenAPI", () => {
  const schemas = app.getOpenAPIDocument(OPENAPI_CONFIG).components?.schemas as Record<string, any>;

  it("both responses reference one shared Breakdown schema of 4 integer % fields", () => {
    expect(schemas.SubmitTestResponse.properties.breakdown.$ref).toBe(
      "#/components/schemas/Breakdown",
    );
    expect(schemas.GetResultResponse.properties.breakdown.$ref).toBe(
      "#/components/schemas/Breakdown",
    );
    const b = schemas.Breakdown;
    expect(Object.keys(b.properties).sort()).toEqual(["ei", "jp", "sn", "tf"]);
    for (const field of Object.values(b.properties) as any[]) {
      expect(field).toMatchObject({ type: "integer", minimum: 0, maximum: 100 });
    }
  });
});

// SHAPE-1 cross-endpoint contract: exactly three shared pieces (Breakdown above, Character and
// House here). Every full-result response points at the one definition by $ref; a copy written
// inline in one endpoint would break this. Deliberately not extended to other fields.
describe("SHAPE-1 — OpenAPI shared Character and House", () => {
  const schemas = app.getOpenAPIDocument(OPENAPI_CONFIG).components?.schemas as Record<string, any>;

  it("submit, get-by-id and the share view reference one shared Character schema", () => {
    for (const name of ["SubmitTestResponse", "GetResultResponse", "SharedResultView"]) {
      expect(schemas[name].properties.character.$ref, name).toBe("#/components/schemas/Character");
    }
    expect(Object.keys(schemas.Character.properties).sort()).toEqual([
      "body",
      "imageUrl",
      "name",
      "tagline",
    ]);
  });

  it("submit, get-by-id and the share view reference one shared House schema of the 4 houses, at top level", () => {
    for (const name of ["SubmitTestResponse", "GetResultResponse", "SharedResultView"]) {
      expect(schemas[name].properties.house.$ref, name).toBe("#/components/schemas/House");
    }
    expect([...schemas.House.enum].sort()).toEqual(["Foxwit", "Moonmoth", "Swiftwing", "Wolfward"]);
  });
});
