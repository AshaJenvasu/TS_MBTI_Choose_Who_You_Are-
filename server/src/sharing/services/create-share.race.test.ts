import pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createDb } from "../../db/client";
import { clearTestData } from "../../db/testing/test-database";
import { testDatabaseUrl } from "../../db/testing/test-db-url";
import { createShare } from "./create-share.services";

// S1 AC3, deterministic: the get-or-create INSERT ... ON CONFLICT DO NOTHING must WAIT while
// another transaction holds an uncommitted share_link row for the same result_id, and after
// that transaction commits it must return the existing link (the 200 case), not an error.
// No timing guesses: the other transaction is held open on its own connection until we commit.
// Test Postgres (a *_test database): created, migrated and seeded by src/db/testing/global-setup.ts.
const url = testDatabaseUrl();
const pool = new pg.Pool({ connectionString: url });
const { db, close } = createDb(url); // the app's pool (what createShare runs on)

const STILL_PENDING_AFTER_MS = 300;

beforeEach(async () => {
  await clearTestData(pool);
});

afterAll(async () => {
  await clearTestData(pool);
  await pool.end();
  await close();
});

async function insertGuestResult() {
  const { rows } = await pool.query<{ id: string; guest_token: string }>(
    `insert into test_result (guest_token, mbti_type, matched_character_id,
                              ei_score, sn_score, tf_score, jp_score)
     select gen_random_uuid(), c.mbti_type, c.id, 0, 0, 0, 0
       from "character" c where c.mbti_type = 'ENFP'
     returning id, guest_token`,
  );
  return { id: rows[0]!.id, token: rows[0]!.guest_token };
}

/** "pending" if `p` has not settled within `ms`, else "settled". Never throws. */
function stateAfter(p: Promise<unknown>, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"pending">((resolve) => {
    timer = setTimeout(() => resolve("pending"), ms);
  });
  const settled = p.then(
    () => "settled" as const,
    () => "settled" as const,
  );
  return Promise.race([settled, timeout]).finally(() => clearTimeout(timer));
}

describe("createShare — AC3 waits for an uncommitted insert of the same result, then returns it", () => {
  it("blocks while transaction A holds the row, and after A commits returns A's token as existing (200)", async () => {
    const guest = await insertGuestResult();
    const tokenA = crypto.randomUUID();

    // Transaction A on its own connection (not the app's pool), left open on purpose.
    const other = new pg.Client({ connectionString: url });
    await other.connect();
    let pending: Promise<{ shareToken: string; created: boolean }> | undefined;
    try {
      await other.query("BEGIN");
      await other.query(`insert into share_link (result_id, token) values ($1, $2)`, [
        guest.id,
        tokenA,
      ]);

      // The real get-or-create, from the app's pool. Not awaited yet.
      pending = createShare(db, guest.id, { guestToken: guest.token });
      // Keep a rejection from being reported as unhandled before we await it below.
      pending.catch(() => {});

      expect(await stateAfter(pending, STILL_PENDING_AFTER_MS)).toBe("pending");

      await other.query("COMMIT");

      const outcome = await pending.then(
        (value) => ({ ok: true as const, value }),
        (error: unknown) => ({ ok: false as const, error: String(error) }),
      );
      expect(outcome).toEqual({ ok: true, value: { shareToken: tokenA, created: false } });

      const { rows } = await pool.query(
        `select result_id, token from share_link where result_id = $1`,
        [guest.id],
      );
      expect(rows).toEqual([{ result_id: guest.id, token: tokenA }]);
    } finally {
      // Never leave a lock or a connection behind: roll back (no-op after COMMIT), let the
      // blocked call finish, then close the extra connection.
      await other.query("ROLLBACK").catch(() => {});
      await pending?.catch(() => {});
      await other.end();
    }
  }, 15_000);
});
