// Review finding 2-1: `db:seed` makes the reference rows equal to seed-data.ts (upsert, in one
// transaction), never deletes, never touches user data, and reports rows the seed no longer has.
// Everything runs on the *_test database; changes are rolled back (or live in temp tables).
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import pg from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "../../db/client";
import { testDatabaseUrl } from "../../db/testing/test-db-url";
import { PAIR_REASONS } from "./pair-reason-seed-data";
import { findReferenceDataDrift } from "./reference-data-drift";
import { CHARACTERS, COMPATIBILITY, MBTI_TYPES } from "./seed-data";
import { seedReferenceData } from "./seed-reference-data";

const url = testDatabaseUrl();
const { db, close } = createDb(url);
afterAll(() => close());

type Tx = Parameters<Parameters<NodePgDatabase["transaction"]>[0]>[0];
class Rollback extends Error {}

/** Runs `work` in a transaction that is always rolled back, so mbti_test is never changed. */
async function inRollback(work: (tx: Tx) => Promise<void>) {
  await db
    .transaction(async (tx) => {
      await work(tx);
      throw new Rollback();
    })
    .catch((err) => {
      if (!(err instanceof Rollback)) throw err;
    });
}

const rows = async (tx: Pick<Tx, "execute">, query: string) =>
  (await tx.execute(sql.raw(query))).rows;

const referenceData = async (tx: Pick<Tx, "execute">) => ({
  types: await rows(
    tx,
    `select type_code, golden_pair_type, house from mbti_type_info order by type_code`,
  ),
  characters: await rows(
    tx,
    `select mbti_type, name, image_url, description from "character" order by mbti_type`,
  ),
  compatibility: await rows(
    tx,
    `select type_code, other_type, kind::text as kind from mbti_type_compatibility
     order by type_code, other_type`,
  ),
  pairReasons: await rows(
    tx,
    `select type_code, kind::text as kind, summary, love, friend, work
     from mbti_type_pair_reason order by type_code, kind::text`,
  ),
});

const byKeys =
  (...keys: string[]) =>
  (a: Record<string, unknown>, b: Record<string, unknown>) =>
    keys.map((k) => String(a[k])).join() < keys.map((k) => String(b[k])).join() ? -1 : 1;

/** What the tables must hold, straight from seed-data.ts and pair-reason-seed-data.ts. */
const SEEDED = {
  types: MBTI_TYPES.map((t) => ({
    type_code: t.typeCode,
    golden_pair_type: t.goldenPairType,
    house: t.house,
  })).sort(byKeys("type_code")),
  characters: CHARACTERS.map((c) => ({
    mbti_type: c.mbtiType,
    name: c.name,
    image_url: c.imageUrl,
    description: c.description,
  })).sort(byKeys("mbti_type")),
  compatibility: COMPATIBILITY.map((c) => ({
    type_code: c.typeCode,
    other_type: c.otherType,
    kind: c.kind,
  })).sort(byKeys("type_code", "other_type")),
  pairReasons: PAIR_REASONS.map(({ typeCode, ...reason }) => ({
    type_code: typeCode,
    ...reason,
  })).sort(byKeys("type_code", "kind")),
};

const characterIds = (tx: Tx) =>
  rows(tx, `select mbti_type, id from "character" order by mbti_type`);

/** Every updatable column of every table gets a wrong value, and a seeded row disappears. */
async function makeStale(tx: Pick<Tx, "execute">) {
  await rows(
    tx,
    `update mbti_type_info set house = 'STALE', golden_pair_type = 'ISTJ' where type_code = 'INTJ'`,
  );
  await rows(
    tx,
    `update "character" set name = 'STALE', image_url = 'STALE', description = 'STALE'
     where mbti_type = 'INTJ'`,
  );
  await rows(
    tx,
    `update mbti_type_compatibility set kind = 'challenging'
     where type_code = 'INFJ' and other_type = 'ENTP'`,
  );
  await rows(
    tx,
    `delete from mbti_type_compatibility where type_code = 'INFJ' and other_type = 'ISTP'`,
  );
  await rows(
    tx,
    `update mbti_type_pair_reason
     set summary = 'STALE', love = 'STALE', friend = 'STALE', work = 'STALE'
     where type_code = 'INTJ' and kind = 'golden'`,
  );
  await rows(
    tx,
    `delete from mbti_type_pair_reason where type_code = 'INTJ' and kind = 'challenging'`,
  );
}

/** A pair the rule gives no row: what a pair removed from the rule would leave behind. */
const EXTRA_PAIR = `insert into mbti_type_compatibility (type_code, other_type, kind)
                    values ('INTJ', 'INTP', 'compatible')`;

describe("seedReferenceData — upsert", () => {
  it("turns stale and missing rows back into exactly the seed", async () => {
    await inRollback(async (tx) => {
      await makeStale(tx);
      expect(await referenceData(tx)).not.toEqual(SEEDED); // positive control

      await seedReferenceData(tx);

      expect(await referenceData(tx)).toEqual(SEEDED);
    });
  });

  it("is idempotent: a second run changes nothing, character ids included", async () => {
    await inRollback(async (tx) => {
      await seedReferenceData(tx);
      const first = [await referenceData(tx), await characterIds(tx)];

      await seedReferenceData(tx);

      expect([await referenceData(tx), await characterIds(tx)]).toEqual(first);
    });
  });

  it("keeps every character id, and leaves users and their results untouched", async () => {
    await inRollback(async (tx) => {
      await rows(
        tx,
        `insert into "user" (id, name, email) values ('seed-u', 'Seed', 'seed@example.test')`,
      );
      await rows(
        tx,
        `insert into test_result (user_id, mbti_type, matched_character_id,
                                  ei_score, sn_score, tf_score, jp_score)
         select 'seed-u', mbti_type, id, 1, 2, 3, 4 from "character" where mbti_type = 'INTJ'`,
      );
      const userData = async () => [
        await rows(tx, `select * from "user" order by id`),
        await rows(tx, `select * from test_result order by id`),
      ];
      const idsBefore = await characterIds(tx);
      const usersBefore = await userData();
      await makeStale(tx);

      await seedReferenceData(tx);

      expect(await characterIds(tx)).toEqual(idsBefore);
      expect(await userData()).toEqual(usersBefore);
    });
  });

  it("never deletes: a row the seed does not have is still there afterwards", async () => {
    await inRollback(async (tx) => {
      await rows(tx, EXTRA_PAIR);

      await seedReferenceData(tx);

      expect((await referenceData(tx)).compatibility).toHaveLength(COMPATIBILITY.length + 1);
    });
  });
});

describe("seedReferenceData — one transaction", () => {
  it.each([
    "mbti_type_compatibility",
    "mbti_type_pair_reason", // the last table written
  ])("when %s fails, the other tables are not changed", async (failing) => {
    // Copies of the reference tables as TEMP tables on one connection: they hide the real ones
    // for this session only and vanish with it, so nothing here can stick to mbti_test.
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      for (const table of [
        "mbti_type_info",
        `"character"`,
        "mbti_type_compatibility",
        "mbti_type_pair_reason",
      ]) {
        await client.query(`create temp table ${table} (like public.${table} including all)`);
      }
      const session = drizzle(client);
      await seedReferenceData(session);
      await makeStale(session);
      const before = await referenceData(session);
      // Makes every write to that table fail.
      await client.query(
        `alter table pg_temp.${failing} add constraint boom check (false) not valid`,
      );

      await expect(seedReferenceData(session)).rejects.toMatchObject({
        cause: { code: "23514", constraint: "boom" },
      });

      expect(await referenceData(session)).toEqual(before);
    } finally {
      await client.end();
    }
  });
});

describe("findReferenceDataDrift — the database against the seed", () => {
  it("the test database has exactly the seeded rows and keys (extra rows are listed)", async () => {
    expect(await findReferenceDataDrift(db)).toEqual([]);
  });

  it("names the extra and missing keys per table, using reads only", async () => {
    await inRollback(async (tx) => {
      await rows(
        tx,
        `insert into mbti_type_info (type_code, golden_pair_type, house)
         values ('XXXX', 'INTJ', 'Foxwit')`,
      );
      await rows(
        tx,
        `insert into "character" (mbti_type, name, image_url, description)
         values ('XXXX', 'x', 'x', 'x')`,
      );
      await rows(tx, EXTRA_PAIR);
      await rows(
        tx,
        `delete from mbti_type_compatibility where type_code = 'INFJ' and other_type = 'ISTP'`,
      );
      await rows(
        tx,
        `insert into mbti_type_pair_reason (type_code, kind, summary, love, friend, work)
         values ('XXXX', 'golden', 'x', 'x', 'x', 'x')`,
      );
      await rows(
        tx,
        `delete from mbti_type_pair_reason where type_code = 'INTJ' and kind = 'golden'`,
      );
      await rows(tx, `set transaction read only`); // any write from here on would throw

      expect(await findReferenceDataDrift(tx)).toEqual([
        { table: "mbti_type_info", extra: ["XXXX"], missing: [] },
        { table: "character", extra: ["XXXX"], missing: [] },
        { table: "mbti_type_compatibility", extra: ["INTJ/INTP"], missing: ["INFJ/ISTP"] },
        { table: "mbti_type_pair_reason", extra: ["XXXX/golden"], missing: ["INTJ/golden"] },
      ]);
    });
  });
});

describe("bun run db:seed (against the *_test database)", () => {
  const SERVER = resolve(__dirname, "../../..");
  // testDatabaseUrl() already refuses any database whose name does not end in _test.
  const runSeed = () =>
    spawnSync("bun", ["src/assessment/repositories/seed.ts"], {
      cwd: SERVER,
      encoding: "utf8",
      env: { ...process.env, DATABASE_URL: url },
    });
  const removeExtraPair = () =>
    db.execute(
      sql`delete from mbti_type_compatibility where type_code = 'INTJ' and other_type = 'INTP'`,
    );

  it("exits 0 and reports nothing when the rows match", async () => {
    await removeExtraPair();

    const run = runSeed();

    expect(run.status).toBe(0);
    expect(run.stderr).toBe("");
  }, 60_000);

  it("with an extra row: says the seed succeeded, names table and key only, exits 1, keeps it", async () => {
    await removeExtraPair();
    await db.execute(sql.raw(EXTRA_PAIR));
    try {
      const run = runSeed();
      const output = `${run.stdout}${run.stderr}`;

      expect(run.status).toBe(1);
      expect(output).toContain("seeded successfully");
      expect(output).toContain("nothing was deleted");
      expect(output).toContain("mbti_type_compatibility: extra INTJ/INTP");
      expect(output).not.toContain("compatible"); // the row's value
      expect(output).not.toContain("postgres://");
      expect((await referenceData(db)).compatibility).toHaveLength(COMPATIBILITY.length + 1);
    } finally {
      await removeExtraPair();
    }
  }, 60_000);
});
