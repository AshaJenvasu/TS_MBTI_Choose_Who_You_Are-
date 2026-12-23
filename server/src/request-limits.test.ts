// Review findings 7-2 (body size cap) and 7-3 (415 and unknown paths in the one error shape).
// None of these requests may reach the database, so the app gets a db that is never used.
import { describe, expect, it } from "vitest";
import { createApp, MAX_BODY_BYTES, OPENAPI_CONFIG } from "./app";
import type { Db } from "./db/client";
import { createAuth } from "./identity/auth";
import { TEST_AUTH_CONFIG } from "./identity/testing/fake-google";

const app = createApp({} as Db, createAuth({} as Db, TEST_AUTH_CONFIG));

const TOO_LARGE = {
  error: { code: "PAYLOAD_TOO_LARGE", message: "Request body is too large" },
};
const UNSUPPORTED = {
  error: { code: "UNSUPPORTED_MEDIA_TYPE", message: "Content-Type must be application/json" },
};
const NOT_FOUND = { error: { code: "NOT_FOUND", message: "Not found" } };

const JSON_TYPE = { "content-type": "application/json" };
/** Valid JSON of exactly `bytes` bytes: an object the route's validator rejects. */
const jsonOfSize = (bytes: number) => `{"pad":"${"x".repeat(bytes - 10)}"}`;

describe("body size limit", () => {
  it("is 16 KB", () => {
    expect(MAX_BODY_BYTES).toBe(16 * 1024);
    expect(jsonOfSize(100)).toHaveLength(100);
  });

  const paths = [
    "/api/test/submit",
    "/api/share",
    "/api/results/00000000-0000-4000-8000-000000000000/claim",
    "/api/auth/sign-in/social",
  ];

  it.each(paths)("%s: one byte over (Content-Length) → 413", async (path) => {
    const body = jsonOfSize(MAX_BODY_BYTES + 1);
    const res = await app.request(path, {
      method: "POST",
      headers: { ...JSON_TYPE, "content-length": String(body.length) },
      body,
    });

    expect(res.status).toBe(413);
    expect(await res.json()).toEqual(TOO_LARGE);
  });

  it("a streamed body without Content-Length is cut off too → 413", async () => {
    const res = await app.request(
      new Request("http://localhost/test/submit", {
        method: "POST",
        headers: JSON_TYPE,
        body: new Blob([jsonOfSize(MAX_BODY_BYTES + 1)]).stream(),
        duplex: "half",
      } as RequestInit),
    );

    expect(res.status).toBe(413);
    expect(await res.json()).toEqual(TOO_LARGE);
  });

  it("exactly at the limit still reaches the route's validator (400, not 413)", async () => {
    const res = await app.request("/api/test/submit", {
      method: "POST",
      headers: JSON_TYPE,
      body: jsonOfSize(MAX_BODY_BYTES),
    });

    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("INVALID_ANSWERS");
  });
});

describe("415 in the one error shape", () => {
  const cases = ["/api/test/submit", "/api/share"].flatMap((path) =>
    [
      ["text/plain", { "content-type": "text/plain" }],
      ["a form", { "content-type": "application/x-www-form-urlencoded" }],
      ["no Content-Type", {}],
    ].map(([name, headers]) => [path, name as string, headers as Record<string, string>] as const),
  );

  it.each(cases)("%s with %s → 415", async (path, _name, headers) => {
    const res = await app.request(path, {
      method: "POST",
      headers,
      body: new TextEncoder().encode("{}"),
    });

    expect(res.status).toBe(415);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual(UNSUPPORTED);
  });
});

describe("unknown path or method in the one error shape", () => {
  it.each([
    ["GET", "/nope"],
    ["GET", "/api/test/submit"],
    ["DELETE", "/api/share"],
  ])("%s %s → 404", async (method, path) => {
    const res = await app.request(path, { method });

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual(NOT_FOUND);
  });
});

describe("OpenAPI", () => {
  it.each(["/api/test/submit", "/api/share"])("POST %s documents 413 and 415", (path) => {
    const operation = app.getOpenAPIDocument(OPENAPI_CONFIG).paths[path]?.post;

    expect(Object.keys(operation?.responses ?? {})).toEqual(expect.arrayContaining(["413", "415"]));
  });
});
