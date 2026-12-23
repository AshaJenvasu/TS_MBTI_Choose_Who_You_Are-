import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import pg from "pg";
import { createApp } from "../app";
import { createDb } from "../db/client";
import { assertTestDatabase, clearTestData } from "../db/testing/test-database";
import { testDatabaseUrl } from "../db/testing/test-db-url";
import { createAuth } from "./auth";
import {
  createTestClient,
  type GoogleProfile,
  PAGE,
  stubGoogleTokenEndpoint,
  TEST_AUTH_CONFIG,
} from "./testing/fake-google";

// First sign-in writes "user" and then "account". Here the database itself refuses the
// account row, so the question is only what happens to the user row.
const url = testDatabaseUrl();
const pool = new pg.Pool({ connectionString: url });
const { db, close } = createDb(url);
const { signIn } = createTestClient(createApp(db, createAuth(db, TEST_AUTH_CONFIG)));

// Used by this file only: the constraint below refuses this Google subject and no other.
const REFUSED: GoogleProfile = {
  sub: "google-sub-account-refused",
  email: "account-refused@example.test",
  name: "Refused",
};
const CONSTRAINT = "account_atomic_test_refusal";
const dropConstraint = () =>
  pool.query(`alter table account drop constraint if exists ${CONSTRAINT}`);

beforeAll(async () => {
  await assertTestDatabase(pool);
  await clearTestData(pool);
  await dropConstraint(); // left over from a run that was killed
  // DDL takes no query parameters: both values are constants of this file.
  await pool.query(
    `alter table account add constraint ${CONSTRAINT} check (account_id <> '${REFUSED.sub}')`,
  );
});

beforeEach(() => {
  stubGoogleTokenEndpoint(() => REFUSED);
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await dropConstraint();
  await clearTestData(pool);
  await pool.end();
  await close();
});

/** Names of the constraints in the errors that were logged (the pg error is a `cause`). */
function loggedConstraints(calls: unknown[][]) {
  const found: string[] = [];
  for (const arg of calls.flat()) {
    for (let e = arg as { constraint?: unknown; cause?: unknown } | undefined; e; ) {
      if (typeof e.constraint === "string") found.push(e.constraint);
      e = e.cause as typeof e;
    }
  }
  return found;
}

const count = async (sql: string, params: string[] = []) => {
  const { rows } = await pool.query<{ n: string }>(sql, params);
  return Number(rows[0]?.n);
};

describe("Google first sign-in — user and account are written together", () => {
  it("leaves no user row when the database refuses the account row", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});

    const { res } = await signIn();

    // The failure is the one set up above, reached through the real callback route.
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(`${PAGE}?error=unable_to_create_user`);
    expect(loggedConstraints(errors.mock.calls)).toEqual([CONSTRAINT]);

    expect(await count(`select count(*) as n from "user" where email = $1`, [REFUSED.email])).toBe(
      0,
    );
    expect(
      await count(`select count(*) as n from account where account_id = $1`, [REFUSED.sub]),
    ).toBe(0);
    expect(await count(`select count(*) as n from session`)).toBe(0);
  });
});
