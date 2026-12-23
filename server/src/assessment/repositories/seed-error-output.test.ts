// When `db:seed` cannot reach the database, its output must not carry anything from DATABASE_URL
// (host, user, password, URL): only a generic line with an error code, and exit 1.
// Every value here is fake. Assertions compare names and booleans, so a failure never echoes output.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { testDatabaseUrl } from "../../db/testing/test-db-url";

const SEED = resolve(__dirname, "seed.ts");
const USER = "FAKE_USER_xyz";
const PASSWORD = "FAKE_PASSWORD_xyz";
const HOST = "fake-host-xyz.invalid";
const fakeUrl = (hostAndPort: string) => `postgres://${USER}:${PASSWORD}@${hostAndPort}/fake_db`;

/** The real *_test server and database, with a user and password it must reject. */
const rejectedTestDbUrl = () => {
  const url = new URL(testDatabaseUrl());
  url.username = USER;
  url.password = PASSWORD;
  return url.toString();
};

describe("bun run db:seed when the database cannot be reached", () => {
  // An empty working directory, so Bun loads no .env file into the seed process.
  const cwd = mkdtempSync(join(tmpdir(), "seed-error-"));
  afterAll(() => rmSync(cwd, { recursive: true, force: true }));

  const runSeed = (url: string) => {
    const inherited = Object.entries(process.env).filter(([key]) => !key.startsWith("PG"));
    return spawnSync("bun", [SEED], {
      cwd,
      encoding: "utf8",
      // Never empty: seed.ts would fall back to the dev database.
      env: { ...Object.fromEntries(inherited), DATABASE_URL: url },
    });
  };

  it.each([
    {
      name: "closed port",
      url: () => fakeUrl("127.0.0.1:1"),
      secrets: ["127.0.0.1"],
      code: "ECONNREFUSED",
    },
    { name: "unknown host", url: () => fakeUrl(`${HOST}:5432`), secrets: [HOST], code: null },
    { name: "malformed URL", url: () => fakeUrl(`[${HOST}`), secrets: [HOST], code: null },
    {
      name: "bad percent encoding",
      url: () => `postgres://${USER}:${PASSWORD}%E0%A4%A@${HOST}:5432/fake_db`,
      secrets: [HOST],
      code: null,
    },
    { name: "rejected password", url: rejectedTestDbUrl, secrets: [], code: "28P01" },
  ])(
    "$name: exits 1 and prints only a generic line with a code",
    ({ url, secrets, code }) => {
      const databaseUrl = url();
      const run = runSeed(databaseUrl);
      const output = `${run.stdout}${run.stderr}`.toLowerCase();
      const forbidden = Object.entries({
        user: USER,
        password: PASSWORD,
        url: databaseUrl,
        ...Object.fromEntries(secrets.map((host) => ["host", host])),
      });

      const leaked = forbidden
        .filter(([, value]) => output.includes(value.toLowerCase()))
        .map(([label]) => label);

      expect(leaked).toEqual([]);
      expect(run.status).toBe(1);
      expect(run.stdout).toBe("");
      const line = /^db:seed failed \(code: ([A-Z0-9_]+)\)$/.exec(run.stderr.trim());
      expect(line !== null).toBe(true);
      if (code !== null) expect(line?.[1]).toBe(code);
    },
    60_000,
  );
});
