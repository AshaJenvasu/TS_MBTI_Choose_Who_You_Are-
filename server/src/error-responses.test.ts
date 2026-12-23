import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import pg from "pg";
import { createApp } from "./app";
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

// H4 regression net: every error response of the API, locked BEFORE the error-body refactor.
// Messages we write ourselves are locked letter by letter (toEqual on the whole body, so an
// extra field fails too). Messages built from Zod are locked as code + shape only.
// Test Postgres (a *_test database): created, migrated and seeded by src/db/testing/global-setup.ts.
const url = testDatabaseUrl();
const pool = new pg.Pool({ connectionString: url });
const { db, close } = createDb(url);
const auth = createAuth(db, TEST_AUTH_CONFIG);
const app = createApp(db, auth);
const client = createTestClient(app);

const BOB: GoogleProfile = { sub: "google-sub-bob-h4", email: "bob-h4@example.test", name: "Bob" };

const BAD_ID = { error: { code: "INVALID_RESULT_ID", message: "resultId must be a valid UUID" } };
const AUTH_REQUIRED = {
  error: { code: "AUTH_REQUIRED", message: "X-Guest-Token header is required" },
};
const NOT_FOUND = { error: { code: "RESULT_NOT_FOUND", message: "Result not found" } };
const UNAUTHORIZED = { error: { code: "UNAUTHORIZED", message: "Authentication required" } };
const BAD_PAGE = {
  error: { code: "INVALID_PAGE", message: "page must be an integer from 1 to 1000" },
};
const BAD_JSON = { error: { code: "INVALID_ANSWERS", message: "Request body must be valid JSON" } };
// POST /share (S1): malformed JSON in the same shape as submit, with the route's body code.
const SHARE_BAD_JSON = {
  error: { code: "INVALID_RESULT_ID", message: "Request body must be valid JSON" },
};

// Fixtures, set once (every request below fails, so nothing changes between tests).
let alice: CookieJar;
let bob: CookieJar;
let guest: { id: string; token: string };
let bobsResultId: string;
const nowhere = "00000000-0000-4000-8000-000000000000";
const fakeSession = () => {
  const jar = new CookieJar();
  jar.set("better-auth.session_token", "not-a-real-token.not-a-real-signature");
  return jar;
};

async function signInAs(who: GoogleProfile) {
  stubGoogleTokenEndpoint(() => who);
  const { jar } = await client.signIn();
  vi.restoreAllMocks();
  return jar;
}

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

beforeAll(async () => {
  await clearTestData(pool);
  alice = await signInAs(ALICE);
  bob = await signInAs(BOB);
  const { rows } = await pool.query<{ id: string }>(`select id from "user" where email = $1`, [
    BOB.email,
  ]);
  const g = await insertResult(null);
  guest = { id: g.id, token: g.guest_token! };
  bobsResultId = (await insertResult(rows[0]!.id)).id;
});

afterAll(async () => {
  await clearTestData(pool);
  await pool.end();
  await close();
});

type Req = { path: string; method?: string; headers?: Record<string, string>; body?: string };

function send({ path, method = "GET", headers = {}, body }: Req, jar?: CookieJar) {
  const h = { ...headers };
  if (jar) h.Cookie = jar.header();
  return app.request(path, { method, headers: h, body });
}

/** A POST /share request with a JSON body (S1). */
const shareReq = (body: unknown, headers: Record<string, string> = {}): Req => ({
  path: "/api/share",
  method: "POST",
  headers: { "content-type": "application/json", ...headers },
  body: JSON.stringify(body),
});

/** [case, request (built lazily, after the fixtures exist), status, exact body]. */
type ExactCase = [string, () => [Req, CookieJar?], number, unknown];

const exactCases: ExactCase[] = [
  // GET /results/:resultId (optional session)
  [
    "GET result: resultId not a UUID (with token)",
    () => [{ path: "/api/results/not-a-uuid", headers: { "X-Guest-Token": guest.token } }],
    400,
    BAD_ID,
  ],
  [
    "GET result: X-Guest-Token empty",
    () => [{ path: `/api/results/${guest.id}`, headers: { "X-Guest-Token": "" } }],
    400,
    AUTH_REQUIRED,
  ],
  [
    "GET result: no token, no session",
    () => [{ path: `/api/results/${guest.id}` }],
    400,
    AUTH_REQUIRED,
  ],
  [
    "GET result: no token, invalid session cookie",
    () => [{ path: `/api/results/${guest.id}` }, fakeSession()],
    400,
    AUTH_REQUIRED,
  ],
  [
    "GET result: bad resultId AND empty token (param checked first)",
    () => [{ path: "/api/results/not-a-uuid", headers: { "X-Guest-Token": "" } }],
    400,
    BAD_ID,
  ],
  [
    "GET result: bad resultId, no token, no session",
    () => [{ path: "/api/results/not-a-uuid" }],
    400,
    BAD_ID,
  ],
  [
    "GET result: well-formed id that does not exist",
    () => [{ path: `/api/results/${nowhere}`, headers: { "X-Guest-Token": guest.token } }],
    404,
    NOT_FOUND,
  ],
  [
    "GET result: guest result with a wrong token",
    () => [{ path: `/api/results/${guest.id}`, headers: { "X-Guest-Token": nowhere } }],
    404,
    NOT_FOUND,
  ],
  [
    "GET result: someone else's result (Bob's, Alice's session)",
    () => [{ path: `/api/results/${bobsResultId}` }, alice],
    404,
    NOT_FOUND,
  ],

  // POST /results/:resultId/claim (requireAuth first)
  [
    "POST claim: no session",
    () => [
      {
        path: `/api/results/${guest.id}/claim`,
        method: "POST",
        headers: { "X-Guest-Token": guest.token },
      },
    ],
    401,
    UNAUTHORIZED,
  ],
  [
    "POST claim: no session AND bad resultId (401 before validation)",
    () => [{ path: "/api/results/not-a-uuid/claim", method: "POST" }],
    401,
    UNAUTHORIZED,
  ],
  [
    "POST claim: resultId not a UUID",
    () => [
      {
        path: "/api/results/not-a-uuid/claim",
        method: "POST",
        headers: { "X-Guest-Token": guest.token },
      },
      alice,
    ],
    400,
    BAD_ID,
  ],
  [
    "POST claim: X-Guest-Token missing",
    () => [{ path: `/api/results/${guest.id}/claim`, method: "POST" }, alice],
    400,
    AUTH_REQUIRED,
  ],
  [
    "POST claim: X-Guest-Token empty",
    () => [
      { path: `/api/results/${guest.id}/claim`, method: "POST", headers: { "X-Guest-Token": "" } },
      alice,
    ],
    400,
    AUTH_REQUIRED,
  ],
  [
    "POST claim: bad resultId AND token missing (param checked first)",
    () => [{ path: "/api/results/not-a-uuid/claim", method: "POST" }, alice],
    400,
    BAD_ID,
  ],
  [
    "POST claim: well-formed id that does not exist",
    () => [
      {
        path: `/api/results/${nowhere}/claim`,
        method: "POST",
        headers: { "X-Guest-Token": guest.token },
      },
      alice,
    ],
    404,
    NOT_FOUND,
  ],
  [
    "POST claim: guest result with a wrong token",
    () => [
      {
        path: `/api/results/${guest.id}/claim`,
        method: "POST",
        headers: { "X-Guest-Token": nowhere },
      },
      alice,
    ],
    404,
    NOT_FOUND,
  ],
  [
    "POST claim: someone else's result (Bob's)",
    () => [
      {
        path: `/api/results/${bobsResultId}/claim`,
        method: "POST",
        headers: { "X-Guest-Token": guest.token },
      },
      alice,
    ],
    404,
    NOT_FOUND,
  ],

  // GET /results (requireAuth first)
  ["GET results: no session", () => [{ path: "/api/results" }], 401, UNAUTHORIZED],
  [
    "GET results: no session AND bad page (401 before validation)",
    () => [{ path: "/api/results?page=abc" }],
    401,
    UNAUTHORIZED,
  ],
  [
    "GET results: invalid session cookie",
    () => [{ path: "/api/results" }, fakeSession()],
    401,
    UNAUTHORIZED,
  ],
  ["GET results: page=abc", () => [{ path: "/api/results?page=abc" }, alice], 400, BAD_PAGE],
  ["GET results: page=0", () => [{ path: "/api/results?page=0" }, alice], 400, BAD_PAGE],
  ["GET results: page=1001", () => [{ path: "/api/results?page=1001" }, bob], 400, BAD_PAGE],

  // GET /api/me (requireAuth)
  ["GET me: no session", () => [{ path: "/api/me" }], 401, UNAUTHORIZED],
  ["GET me: invalid session cookie", () => [{ path: "/api/me" }, fakeSession()], 401, UNAUTHORIZED],

  // POST /test/submit: the two messages we write ourselves
  [
    "POST submit: malformed JSON",
    () => [
      {
        path: "/api/test/submit",
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{ not json",
      },
    ],
    400,
    BAD_JSON,
  ],
  [
    "POST submit: empty body with a JSON content-type",
    () => [
      { path: "/api/test/submit", method: "POST", headers: { "content-type": "application/json" } },
    ],
    400,
    BAD_JSON,
  ],

  // POST /share (S1, optional session; zod-openapi checks the header before the body)
  [
    "POST share: resultId not a UUID (with token)",
    () => [shareReq({ resultId: "not-a-uuid" }, { "X-Guest-Token": guest.token })],
    400,
    BAD_ID,
  ],
  [
    "POST share: resultId missing (with token)",
    () => [shareReq({}, { "X-Guest-Token": guest.token })],
    400,
    BAD_ID,
  ],
  [
    "POST share: malformed JSON",
    () => [
      {
        path: "/api/share",
        method: "POST",
        headers: { "content-type": "application/json", "X-Guest-Token": guest.token },
        body: "{ not json",
      },
    ],
    400,
    SHARE_BAD_JSON,
  ],
  [
    "POST share: empty body with a JSON content-type",
    () => [
      {
        path: "/api/share",
        method: "POST",
        headers: { "content-type": "application/json", "X-Guest-Token": guest.token },
      },
    ],
    400,
    SHARE_BAD_JSON,
  ],
  [
    "POST share: no token, no session",
    () => [shareReq({ resultId: guest.id })],
    400,
    AUTH_REQUIRED,
  ],
  [
    "POST share: X-Guest-Token empty",
    () => [shareReq({ resultId: guest.id }, { "X-Guest-Token": "" })],
    400,
    AUTH_REQUIRED,
  ],
  [
    "POST share: no token, invalid session cookie",
    () => [shareReq({ resultId: guest.id }), fakeSession()],
    400,
    AUTH_REQUIRED,
  ],
  [
    "POST share: bad resultId AND empty token (header checked first)",
    () => [shareReq({ resultId: "not-a-uuid" }, { "X-Guest-Token": "" })],
    400,
    AUTH_REQUIRED,
  ],
  [
    "POST share: bad resultId, no token, no session (body checked before the proof)",
    () => [shareReq({ resultId: "not-a-uuid" })],
    400,
    BAD_ID,
  ],
  [
    "POST share: well-formed id that does not exist",
    () => [shareReq({ resultId: nowhere }, { "X-Guest-Token": guest.token })],
    404,
    NOT_FOUND,
  ],
  [
    "POST share: guest result with a wrong token",
    () => [shareReq({ resultId: guest.id }, { "X-Guest-Token": nowhere })],
    404,
    NOT_FOUND,
  ],
  [
    "POST share: someone else's result (Bob's, Alice's session)",
    () => [shareReq({ resultId: bobsResultId }), alice],
    404,
    NOT_FOUND,
  ],
];

describe("H4 regression net — exact status and body (messages we write)", () => {
  it.each(exactCases)("%s", async (_name, build, status, body) => {
    const [req, jar] = build();
    const res = await send(req, jar);

    expect(res.status).toBe(status);
    expect(await res.json()).toEqual(body);
  });
});

const json = (body: unknown): Req => ({
  path: "/api/test/submit",
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

/** Only { error: { code, message } } with a non-empty string message: nothing else. */
function expectErrorShape(body: unknown, code: string) {
  expect(Object.keys(body as object)).toEqual(["error"]);
  const error = (body as { error: Record<string, unknown> }).error;
  expect(Object.keys(error).sort()).toEqual(["code", "message"]);
  expect(error.code).toBe(code);
  expect(typeof error.message).toBe("string");
  expect((error.message as string).length).toBeGreaterThan(0);
}

describe("H4 regression net — INVALID_ANSWERS from Zod (code + shape only)", () => {
  it.each([
    ["questionId is a string", { answers: [{ questionId: "x", value: 3 }] }],
    ["answers missing", {}],
    ["answers not an array", { answers: "nope" }],
    ["empty answers", { answers: [] }],
    ["value out of range", { answers: [{ questionId: 1, value: 9 }] }],
  ])("%s → 400 INVALID_ANSWERS", async (_name, body) => {
    const res = await send(json(body));

    expect(res.status).toBe(400);
    expectErrorShape(await res.json(), "INVALID_ANSWERS");
  });
});

describe("H4 AC6 — a 400 INVALID_ANSWERS never echoes the input", () => {
  const MARKER = "zz-h4-marker-7f3c";
  it.each([
    ["marker as a value", { answers: [{ questionId: 1, value: MARKER }] }],
    ["marker as a questionId", { answers: [{ questionId: MARKER, value: 3 }] }],
    ["marker as the answers field", { answers: MARKER }],
    ["marker as an unknown key (body otherwise invalid)", { answers: [], [MARKER]: MARKER }],
    [
      "marker as an unknown key inside an answer",
      { answers: [{ questionId: 1, value: 3, [MARKER]: 1 }] },
    ],
  ])("%s → 400 without the marker", async (_name, body) => {
    const res = await send(json(body));
    const text = await res.text();

    expect(res.status).toBe(400);
    expectErrorShape(JSON.parse(text), "INVALID_ANSWERS");
    expect(text).not.toContain(MARKER);
  });
});

// GET /share/:shareToken (S2, public). Separate from exactCases on purpose: the body is read
// as text first, so a non-JSON answer fails on toEqual instead of a JSON parse error.
const SHARE_NOT_FOUND = { error: { code: "SHARE_NOT_FOUND", message: "Share link not found" } };
const INVALID_SHARE_TOKEN = {
  error: { code: "INVALID_SHARE_TOKEN", message: "shareToken must be a valid UUID" },
};

describe("H4 regression net — GET /share/:shareToken (exact status and body)", () => {
  const cases: ExactCase[] = [
    [
      "GET share: shareToken not a UUID",
      () => [{ path: "/api/share/not-a-uuid" }],
      400,
      INVALID_SHARE_TOKEN,
    ],
    [
      "GET share: shareToken not a UUID, with a guest token and a session (ignored)",
      () => [{ path: "/api/share/not-a-uuid", headers: { "X-Guest-Token": guest.token } }, alice],
      400,
      INVALID_SHARE_TOKEN,
    ],
    [
      "GET share: well-formed token that is no link",
      () => [{ path: `/api/share/${nowhere}` }],
      404,
      SHARE_NOT_FOUND,
    ],
    [
      "GET share: a result id is not a share token",
      () => [{ path: `/api/share/${guest.id}` }],
      404,
      SHARE_NOT_FOUND,
    ],
  ];

  it.each(cases)("%s", async (_name, build, status, body) => {
    const [req, jar] = build();
    const res = await send(req, jar);
    const text = await res.text();
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {}

    expect(res.status).toBe(status);
    expect(parsed).toEqual(body);
  });
});

// GET /share/:shareToken/compare (S3, optional session). Order of the checks is the framework's
// (zod-openapi: query → param → header), then the handler (proof → token → owner). This describe
// adds its own share link (beforeAll) so the RESULT_NOT_FOUND cases reach the owner check.
describe("H4 regression net — GET /share/:shareToken/compare (exact status and body)", () => {
  let linkToken: string;
  beforeAll(async () => {
    linkToken = crypto.randomUUID();
    await pool.query(`insert into share_link (result_id, token) values ($1, $2)`, [
      bobsResultId,
      linkToken,
    ]);
  });

  const cmp = (token: string, myResultId?: string) =>
    `/api/share/${token}/compare${myResultId === undefined ? "" : `?myResultId=${myResultId}`}`;

  const cases: ExactCase[] = [
    [
      "compare: myResultId missing",
      () => [{ path: cmp(linkToken), headers: { "X-Guest-Token": guest.token } }],
      400,
      BAD_ID,
    ],
    [
      "compare: myResultId not a UUID",
      () => [{ path: cmp(linkToken, "not-a-uuid"), headers: { "X-Guest-Token": guest.token } }],
      400,
      BAD_ID,
    ],
    [
      "compare: shareToken not a UUID",
      () => [{ path: cmp("not-a-uuid", guest.id), headers: { "X-Guest-Token": guest.token } }],
      400,
      INVALID_SHARE_TOKEN,
    ],
    [
      "compare: myResultId AND shareToken malformed (query checked first)",
      () => [{ path: cmp("not-a-uuid", "not-a-uuid"), headers: { "X-Guest-Token": guest.token } }],
      400,
      BAD_ID,
    ],
    [
      "compare: shareToken malformed AND empty token (param checked before header)",
      () => [{ path: cmp("not-a-uuid", guest.id), headers: { "X-Guest-Token": "" } }],
      400,
      INVALID_SHARE_TOKEN,
    ],
    [
      "compare: no token, no session",
      () => [{ path: cmp(linkToken, guest.id) }],
      400,
      AUTH_REQUIRED,
    ],
    [
      "compare: X-Guest-Token empty (even with a session)",
      () => [{ path: cmp(linkToken, guest.id), headers: { "X-Guest-Token": "" } }, alice],
      400,
      AUTH_REQUIRED,
    ],
    [
      "compare: no token, invalid session cookie",
      () => [{ path: cmp(linkToken, guest.id) }, fakeSession()],
      400,
      AUTH_REQUIRED,
    ],
    [
      "compare: unknown token AND no proof (proof checked first)",
      () => [{ path: cmp(nowhere, guest.id) }],
      400,
      AUTH_REQUIRED,
    ],
    [
      "compare: well-formed token that is no link",
      () => [{ path: cmp(nowhere, guest.id), headers: { "X-Guest-Token": guest.token } }],
      404,
      SHARE_NOT_FOUND,
    ],
    [
      "compare: myResultId does not exist",
      () => [{ path: cmp(linkToken, nowhere), headers: { "X-Guest-Token": guest.token } }],
      404,
      NOT_FOUND,
    ],
    [
      "compare: guest myResultId with a wrong token",
      () => [{ path: cmp(linkToken, guest.id), headers: { "X-Guest-Token": nowhere } }],
      404,
      NOT_FOUND,
    ],
    [
      "compare: someone else's myResultId (Bob's, Alice's session)",
      () => [{ path: cmp(linkToken, bobsResultId) }, alice],
      404,
      NOT_FOUND,
    ],
  ];

  it.each(cases)("%s", async (_name, build, status, body) => {
    const [req, jar] = build();
    const res = await send(req, jar);
    const text = await res.text();
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {}

    expect(res.status).toBe(status);
    expect(parsed).toEqual(body);
  });
});
