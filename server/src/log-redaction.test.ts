// Review finding 1-1: a failed query must never write its parameter values (guest token,
// share token, session token...) to the log, neither from our error handler nor from
// Better Auth's own logger.
import { DrizzleQueryError } from "drizzle-orm/errors";
import pg from "pg";
import { format } from "node:util";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./app";
import { createDb } from "./db/client";
import { clearTestData } from "./db/testing/test-database";
import { testDatabaseUrl } from "./db/testing/test-db-url";
import { redactForLog } from "./errors";
import { createAuth } from "./identity/auth";
import { CookieJar, createTestClient, TEST_AUTH_CONFIG } from "./identity/testing/fake-google";
import { ALICE, stubGoogleTokenEndpoint } from "./identity/testing/fake-google";

const SECRET = "FAKE-SECRET-TOKEN-123";
const QUERY = 'select "id" from "share_link" where "token" = $1';

const queryError = (param = SECRET) =>
  new DrizzleQueryError(
    QUERY,
    [param],
    Object.assign(new Error("connection terminated"), {
      code: "57P01",
      constraint: "share_link_token_unique",
      detail: `Key (token)=(${SECRET}) already exists.`,
    }),
  );

const printed = (...values: unknown[]) => format(...values);

/** Spies every console method and returns everything printed through them, as one string. */
function captureConsole() {
  const lines: string[] = [];
  for (const method of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      lines.push(format(...args));
    });
  }
  return () => lines.join("\n");
}

afterEach(() => vi.restoreAllMocks());

describe("redactForLog", () => {
  it("positive control: the raw error really does print the parameter", () => {
    expect(printed(queryError())).toContain(SECRET);
  });

  it("keeps the SQL, the cause message, code and constraint; drops params and the cause detail", () => {
    const out = printed(redactForLog(queryError()));

    expect(out).not.toContain(SECRET);
    expect(out).toContain(QUERY);
    expect(out).toContain("connection terminated");
    expect(out).toContain("57P01");
    expect(out).toContain("share_link_token_unique");
    expect(out).toContain("log-redaction.test"); // stack frames survive
  });

  it("a parameter that looks like a stack frame does not survive in the stack", () => {
    const out = printed(redactForLog(queryError(`x\n    at ${SECRET}`)));

    expect(out).not.toContain(SECRET);
  });

  it("redacts a query error wrapped as the cause of another error, or inside an object", () => {
    const wrapped = new Error("outer failure", { cause: queryError() });

    expect(printed(redactForLog(wrapped))).not.toContain(SECRET);
    expect(printed(redactForLog(wrapped))).toContain("outer failure");
    expect(printed(redactForLog({ error: queryError(), list: [queryError()] }))).not.toContain(
      SECRET,
    );
  });

  it("redacts the params of a query error already turned into a string", () => {
    const out = printed(redactForLog(`Failed to do it: ${queryError().message}`));

    expect(out).not.toContain(SECRET);
    expect(out).toContain("Failed to do it");
  });

  it("leaves unrelated errors and values as they are", () => {
    const plain = new Error("plain failure");

    expect(redactForLog(plain)).toBe(plain);
    expect(redactForLog("hello")).toBe("hello");
    expect(redactForLog(42)).toBe(42);
  });
});

describe("globalErrorHandler — a failed query is logged without its parameters", () => {
  it("500 as before, and the secret is not in the log", async () => {
    const output = captureConsole();
    const app = createApp({} as never);
    app.get("/boom", () => {
      throw queryError();
    });

    const res = await app.request("/boom");

    expect(res.status).toBe(500);
    expect(output()).toContain("connection terminated");
    expect(output()).not.toContain(SECRET);
  });
});

describe("Better Auth's logger — a failed session query never logs the session token", () => {
  const url = testDatabaseUrl();
  const pool = new pg.Pool({ connectionString: url });

  beforeEach(() => clearTestData(pool));
  afterAll(async () => {
    await clearTestData(pool);
    await pool.end();
  });

  it.each(["/api/auth/get-session", "/api/me"])("%s with the database down", async (path) => {
    const alive = createDb(url);
    const dead = createDb(url);
    stubGoogleTokenEndpoint(() => ALICE);
    const jar = new CookieJar();
    await createTestClient(createApp(alive.db, createAuth(alive.db, TEST_AUTH_CONFIG))).signIn(jar);
    const { rows } = await pool.query<{ token: string }>("select token from session");
    const token = rows[0]!.token;
    await alive.close();
    await dead.close(); // every query on it now fails, with its parameters in the error

    const output = captureConsole();
    const app = createApp(dead.db, createAuth(dead.db, TEST_AUTH_CONFIG));
    const res = await createTestClient(app).request(path, jar);

    expect(res.status).toBe(500);
    expect(output()).toContain("Failed query"); // positive control: the failure was logged
    expect(output()).not.toContain(token);
  });
});
