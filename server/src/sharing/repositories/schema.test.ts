import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import pg from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { testDatabaseUrl } from "../../db/testing/test-db-url";

// S1 AC6: the share_link table, as migrated into the test database by global-setup.ts
// (every file in server/drizzle). Read-only queries on the catalog: no data is written.
const pool = new pg.Pool({ connectionString: testDatabaseUrl() });
const DRIZZLE_DIR = resolve(__dirname, "../../../drizzle");

afterAll(async () => {
  await pool.end();
});

describe("share_link — AC6 columns", () => {
  it("has id, result_id, token (uuid NOT NULL) and created_at (timestamptz NOT NULL default now())", async () => {
    const { rows } = await pool.query(
      `select column_name, data_type, is_nullable
         from information_schema.columns
        where table_schema = 'public' and table_name = 'share_link'
        order by ordinal_position`,
    );
    expect(rows).toEqual([
      { column_name: "id", data_type: "uuid", is_nullable: "NO" },
      { column_name: "result_id", data_type: "uuid", is_nullable: "NO" },
      { column_name: "token", data_type: "uuid", is_nullable: "NO" },
      { column_name: "created_at", data_type: "timestamp with time zone", is_nullable: "NO" },
    ]);

    const { rows: defaults } = await pool.query(
      `select column_default from information_schema.columns
        where table_schema = 'public' and table_name = 'share_link' and column_name = 'created_at'`,
    );
    expect(defaults).toEqual([{ column_default: "now()" }]);
  });
});

describe("share_link — AC6 constraints", () => {
  it("PK(id), UNIQUE(result_id), UNIQUE(token), FK result_id → test_result(id) ON DELETE RESTRICT", async () => {
    const { rows } = await pool.query<{ contype: string; def: string; confdeltype: string }>(
      `select con.contype, pg_get_constraintdef(con.oid) as def, con.confdeltype
         from pg_constraint con
         join pg_class rel on rel.oid = con.conrelid
         join pg_namespace ns on ns.oid = rel.relnamespace
        where ns.nspname = 'public' and rel.relname = 'share_link'`,
    );
    const defs = rows.map((r) => `${r.contype} ${r.def}`).sort();
    expect(defs).toEqual(
      [
        "f FOREIGN KEY (result_id) REFERENCES test_result(id) ON DELETE RESTRICT",
        "p PRIMARY KEY (id)",
        "u UNIQUE (result_id)",
        "u UNIQUE (token)",
      ].sort(),
    );
    // 'r' = RESTRICT (not 'a' NO ACTION, the default when no ON DELETE is given).
    expect(rows.find((r) => r.contype === "f")?.confdeltype).toBe("r");
  });
});

describe("share_link — AC6 the new migration creates only share_link", () => {
  it("migration idx 8 (next after 0007) creates share_link and touches no other table", () => {
    const journal = JSON.parse(readFileSync(join(DRIZZLE_DIR, "meta/_journal.json"), "utf8")) as {
      entries: { idx: number; tag: string }[];
    };
    const entry = journal.entries.find((e) => e.idx === 8);
    expect(entry, "no migration with idx 8 in drizzle/meta/_journal.json").toBeDefined();

    const sql = readFileSync(join(DRIZZLE_DIR, `${entry?.tag}.sql`), "utf8");
    const created = [...sql.matchAll(/CREATE TABLE "([^"]+)"/g)].map((m) => m[1]);
    const altered = [...sql.matchAll(/ALTER TABLE "([^"]+)"/g)].map((m) => m[1]);
    expect(created).toEqual(["share_link"]);
    expect(altered.every((t) => t === "share_link")).toBe(true);
    expect(sql).not.toMatch(/\bDROP\b/);
  });
});
