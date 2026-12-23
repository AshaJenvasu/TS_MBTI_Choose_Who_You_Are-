// Review finding 5-1: a guest token is a UUID, so its letter case does not matter, the same
// on every endpoint that takes it (claim already compares it in a uuid column).
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app";
import { QUESTIONS } from "./assessment/services/question-bank";
import { createDb } from "./db/client";
import { clearTestData } from "./db/testing/test-database";
import { testDatabaseUrl } from "./db/testing/test-db-url";

const url = testDatabaseUrl();
const pool = new pg.Pool({ connectionString: url });
const { db, close } = createDb(url);
const app = createApp(db);

let resultId: string;
let upper: string;

beforeAll(async () => {
  await clearTestData(pool);
  const res = await app.request("/api/test/submit", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ answers: QUESTIONS.map((q) => ({ questionId: q.id, value: 4 })) }),
  });
  const body = (await res.json()) as { resultId: string; guestToken: string };
  resultId = body.resultId;
  upper = body.guestToken.toUpperCase();
  expect(upper).not.toBe(body.guestToken); // positive control: the case really differs
});

afterAll(async () => {
  await clearTestData(pool);
  await pool.end();
  await close();
});

describe("an upper-case X-Guest-Token is the same token", () => {
  it("GET /results/:resultId, POST /share and compare all accept it", async () => {
    const headers = { "x-guest-token": upper };

    expect((await app.request(`/api/results/${resultId}`, { headers })).status).toBe(200);

    const share = await app.request("/api/share", {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({ resultId }),
    });
    expect(share.status).toBe(201);
    const { shareToken } = (await share.json()) as { shareToken: string };

    const compare = await app.request(`/api/share/${shareToken}/compare?myResultId=${resultId}`, {
      headers,
    });
    expect(compare.status).toBe(200);
  });

  it("a different token is still refused", async () => {
    const headers = { "x-guest-token": crypto.randomUUID().toUpperCase() };

    expect((await app.request(`/api/results/${resultId}`, { headers })).status).toBe(404);
  });
});
