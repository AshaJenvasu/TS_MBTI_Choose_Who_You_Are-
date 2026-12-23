// ADR-007: the frontend and the API share one origin (a proxy forwards /api), so the API never
// grants another origin anything: no Access-Control-Allow-* header on any route, real or preflight.
import { Hono } from "hono";
import { cors } from "hono/cors";
import { describe, expect, it, vi } from "vitest";
import { createApp, OPENAPI_CONFIG } from "./app";
import type { Db } from "./db/client";
import { DEV_PATHS, mountDevRoutes } from "./dev-routes";
import { createAuth } from "./identity/auth";
import { TEST_AUTH_CONFIG } from "./identity/testing/fake-google";

const OTHER_ORIGIN = "https://evil.example";
const ID = "00000000-0000-4000-8000-000000000000";

// The database is never used: a request that gets that far just becomes a 500, which must
// not carry CORS headers either.
const app = createApp({} as Db, createAuth({} as Db, TEST_AUTH_CONFIG));
const documented = Object.entries(app.getOpenAPIDocument(OPENAPI_CONFIG).paths).flatMap(
  ([path, item]) =>
    Object.keys(item as object).map(
      (method) =>
        [method.toUpperCase(), path.replace("{resultId}", ID).replace("{shareToken}", ID)] as const,
    ),
);
mountDevRoutes(app);

const ROUTES: ReadonlyArray<readonly [string, string]> = [
  ...documented,
  ["POST", "/api/auth/sign-in/social"],
  ["GET", "/api/auth/callback/google"],
  ["POST", "/api/auth/callback/google"],
  ["GET", "/api/auth/get-session"],
  ["POST", "/api/auth/sign-out"],
  ["GET", "/api/auth/error"],
  ...Object.values(DEV_PATHS).map((path) => ["GET", path] as const),
  ["GET", "/api/nope"],
];

const allowHeaders = (res: Response) =>
  [...res.headers.keys()].filter((name) => name.toLowerCase().startsWith("access-control-"));

const preflight = (method: string) => ({
  method: "OPTIONS",
  headers: {
    Origin: OTHER_ORIGIN,
    "Access-Control-Request-Method": method,
    "Access-Control-Request-Headers": "content-type,x-guest-token",
  },
});

describe("no CORS: another origin is never granted access", () => {
  it("positive control: the check does see the headers of an app that has CORS", async () => {
    const open = new Hono().use("*", cors()).get("/x", (c) => c.text("ok"));

    const res = await open.request("/x", { headers: { Origin: OTHER_ORIGIN } });

    expect(allowHeaders(res)).toContain("access-control-allow-origin");
  });

  it("covers every documented route", () => {
    expect(documented.length).toBeGreaterThanOrEqual(8);
  });

  it.each(ROUTES)(
    "%s %s: no Access-Control-* header, request or preflight",
    async (method, path) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.spyOn(console, "log").mockImplementation(() => {});

      const actual = await app.request(path, {
        method,
        headers: { Origin: OTHER_ORIGIN, "content-type": "application/json" },
        ...(method === "POST" ? { body: "{}" } : {}),
      });
      const options = await app.request(path, preflight(method));

      expect(allowHeaders(actual)).toEqual([]);
      expect(allowHeaders(options)).toEqual([]);
      expect(options.status).toBe(404);
      vi.restoreAllMocks();
    },
  );
});
