// ADR-007: one origin, everything under /api. This file locks that every route moved there,
// that login-only routes still require a session there, and that the old paths are gone.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createApp, OPENAPI_CONFIG } from "./app";
import type { Db } from "./db/client";
import { DEV_PATHS, mountDevRoutes } from "./dev-routes";
import { createAuth } from "./identity/auth";
import { TEST_AUTH_CONFIG } from "./identity/testing/fake-google";

// Nothing here may reach the database: no session cookie, and 404s never run a handler.
const app = createApp({} as Db, createAuth({} as Db, TEST_AUTH_CONFIG));

const NOT_FOUND = { error: { code: "NOT_FOUND", message: "Not found" } };
const UNAUTHORIZED = { error: { code: "UNAUTHORIZED", message: "Authentication required" } };
const ID = "00000000-0000-4000-8000-000000000000";

type Operation = { security?: Array<Record<string, unknown>> };
const document = app.getOpenAPIDocument(OPENAPI_CONFIG);
const operations = Object.entries(document.paths).flatMap(([path, item]) =>
  Object.entries(item as Record<string, Operation>).map(([method, operation]) => ({
    route: `${method.toUpperCase()} ${path}`,
    path,
    security: operation.security ?? [],
  })),
);

/** Every route that cannot be used without signing in. */
const LOGIN_ONLY = [
  ["GET", "/api/me"],
  ["GET", "/api/results"],
  ["POST", "/api/results/{resultId}/claim"],
] as const;

describe("OpenAPI — every path is under /api", () => {
  it("lists exactly the expected paths, all starting with /api/, never /api/api", () => {
    expect(Object.keys(document.paths).sort()).toEqual([
      "/api/me",
      "/api/questions",
      "/api/results",
      "/api/results/{resultId}",
      "/api/results/{resultId}/claim",
      "/api/share",
      "/api/share/{shareToken}",
      "/api/share/{shareToken}/compare",
      "/api/test/submit",
    ]);
  });

  it("the login-only list above is exactly what the document marks as session-only", () => {
    const sessionOnly = operations
      .filter((o) => o.security.length > 0 && o.security.every((s) => Object.keys(s).length > 0))
      .map((o) => o.route);

    expect(sessionOnly.sort()).toEqual(LOGIN_ONLY.map(([m, p]) => `${m} ${p}`).sort());
  });
});

describe("login-only routes — no session → 401 at the new path", () => {
  it.each(LOGIN_ONLY)("%s %s", async (method, path) => {
    const res = await app.request(path.replace("{resultId}", ID), {
      method,
      headers: { "X-Guest-Token": ID },
    });

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual(UNAUTHORIZED);
  });
});

describe("old paths are gone: the standard 404", () => {
  it.each([
    ["POST", "/test/submit"],
    ["GET", "/results"],
    ["GET", `/results/${ID}`],
    ["POST", `/results/${ID}/claim`],
    ["POST", "/share"],
    ["GET", `/share/${ID}`],
    ["GET", `/share/${ID}/compare`],
    ["GET", "/me"],
    ["GET", "/doc"],
    ["GET", "/scalar"],
    ["GET", "/dev/auth-test"],
  ])("%s %s → 404", async (method, path) => {
    const dev = createApp({} as Db, createAuth({} as Db, TEST_AUTH_CONFIG));
    mountDevRoutes(dev); // gone from the dev server too, not only from production

    for (const target of [app, dev]) {
      const res = await target.request(path, {
        method,
        headers: { "content-type": "application/json" },
      });
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual(NOT_FOUND);
    }
  });
});

describe("dev-only routes (docs, Scalar, auth test page)", () => {
  const paths = Object.values(DEV_PATHS);

  it("are under /api", () => {
    expect(paths).toEqual(["/api/doc", "/api/scalar", "/api/dev/auth-test"]);
  });

  it.each(paths)("%s is NOT mounted by createApp (what production runs)", async (path) => {
    const res = await app.request(path);

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual(NOT_FOUND);
  });

  it.each(paths)("%s answers once the dev server mounts it (positive control)", async (path) => {
    const dev = createApp({} as Db);
    mountDevRoutes(dev);

    expect((await dev.request(path)).status).toBe(200);
  });

  it("the served /api/doc has only /api paths", async () => {
    const dev = createApp({} as Db, createAuth({} as Db, TEST_AUTH_CONFIG));
    mountDevRoutes(dev);

    const served = (await (await dev.request("/api/doc")).json()) as { paths: object };

    expect(Object.keys(served.paths).sort()).toEqual(Object.keys(document.paths).sort());
  });

  it("only src/dev.ts imports the dev routes, and only they import the auth test page", () => {
    const src = resolve(__dirname);
    const sources = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        if (e.isDirectory()) return sources(join(dir, e.name));
        return e.name.endsWith(".ts") && !e.name.endsWith(".test.ts") ? [join(dir, e.name)] : [];
      });
    const importersOf = (module: RegExp) =>
      sources(src)
        .filter((file) => module.test(readFileSync(file, "utf8")))
        .map((file) => relative(src, file).replaceAll("\\", "/"));

    expect(importersOf(/from "[^"]*\/dev-routes"/)).toEqual(["dev.ts"]);
    expect(importersOf(/from "[^"]*\/auth-test-page"/)).toEqual(["dev-routes.ts"]);
  });
});
