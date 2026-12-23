// pair-reasons ticket 1: what the mbti_type_pair_reason table itself refuses.
// Every insert runs in a transaction that is always rolled back, after deleting the rows the type
// may already have, so these tests hold whether or not the seed has text for that type.
import pg from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { testDatabaseUrl } from "../../db/testing/test-db-url";

const pool = new pg.Pool({ connectionString: testDatabaseUrl() });
afterAll(() => pool.end());

type Row = Record<
  "type_code" | "kind" | "summary" | "love" | "friend" | "work",
  string | null | undefined
>;

const VALID: Row = {
  type_code: "ENFP",
  kind: "golden",
  summary: "ภาพรวม",
  love: "ความรัก",
  friend: "เพื่อน",
  work: "งาน",
};
const TEXT_COLUMNS = ["summary", "love", "friend", "work"] as const;

/** Inserts the rows one by one and returns how many went in; nothing is kept. */
async function insertThenRollback(...rows: Row[]) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query(`delete from mbti_type_pair_reason where type_code = $1`, [VALID.type_code]);
    let inserted = 0;
    for (const r of rows) {
      const { rowCount } = await client.query(
        `insert into mbti_type_pair_reason (type_code, kind, summary, love, friend, work)
         values ($1, $2, $3, $4, $5, $6)`,
        [r.type_code, r.kind, r.summary, r.love, r.friend, r.work],
      );
      inserted += rowCount ?? 0;
    }
    return inserted;
  } finally {
    await client.query("rollback");
    client.release();
  }
}

describe("mbti_type_pair_reason constraints", () => {
  it("control: one type holds one row of each of the three kinds", async () => {
    const rows = ["golden", "compatible", "challenging"].map((kind) => ({ ...VALID, kind }));
    expect(await insertThenRollback(...rows)).toBe(3);
  });

  it.each(TEXT_COLUMNS)("%s cannot be empty or only white space → 23514", async (column) => {
    for (const blank of ["", "  \n"]) {
      await expect(insertThenRollback({ ...VALID, [column]: blank })).rejects.toMatchObject({
        code: "23514",
        constraint: `mbti_type_pair_reason_${column}_not_blank`,
      });
    }
  });

  it.each(TEXT_COLUMNS)("%s cannot be NULL → 23502", async (column) => {
    await expect(insertThenRollback({ ...VALID, [column]: null })).rejects.toMatchObject({
      code: "23502",
      column,
    });
  });

  it("a second row for the same type and kind is refused → 23505", async () => {
    await expect(
      insertThenRollback(VALID, { ...VALID, summary: "อีกข้อความ" }),
    ).rejects.toMatchObject({ code: "23505" });
  });

  it("a type that does not exist is refused → 23503", async () => {
    await expect(insertThenRollback({ ...VALID, type_code: "XXXX" })).rejects.toMatchObject({
      code: "23503",
    });
  });

  it("a kind outside golden / compatible / challenging is refused → 22P02", async () => {
    await expect(insertThenRollback({ ...VALID, kind: "neutral" })).rejects.toMatchObject({
      code: "22P02",
    });
  });
});
