import { OpenAPIHono } from "@hono/zod-openapi";
import { bodyLimit } from "hono/body-limit";
import { createClaimResultRoutes } from "./assessment/controllers/claim-result.controllers";
import { createGetResultRoutes } from "./assessment/controllers/get-result.controllers";
import { createListQuestionsRoutes } from "./assessment/controllers/list-questions.controllers";
import { createListResultsRoutes } from "./assessment/controllers/list-results.controllers";
import { createSubmitTestRoutes } from "./assessment/controllers/submit-test.controllers";
import { createViewerReader } from "./assessment/public";
import type { CachePort } from "./cache/cache-port";
import type { Db } from "./db/client";
import { globalErrorHandler, NOT_FOUND_BODY, PAYLOAD_TOO_LARGE_BODY } from "./errors";
import type { Auth } from "./identity/auth";
import { createMeRoutes } from "./identity/controllers/me.controllers";
import { socialSignInBody } from "./identity/middleware/social-sign-in-body";
import { createShareCompareRoutes } from "./sharing/controllers/compare-share.controllers";
import { createShareRoutes } from "./sharing/controllers/create-share.controllers";
import { createShareViewRoutes } from "./sharing/controllers/view-share.controllers";

export const OPENAPI_CONFIG = {
  openapi: "3.0.0",
  info: { title: "MBTI API", version: "0.1.0" },
} as const;

/**
 * Every route lives under this prefix, so a same-origin proxy needs one rule (ADR-007).
 * The app sends no CORS headers: other origins cannot read it.
 */
export const API_BASE = "/api";

/** Largest request body of any route. The biggest real one (36 answers) is about 1.5 KB. */
export const MAX_BODY_BYTES = 16 * 1024;

/**
 * Largest body under /api/auth/*. A real one is a provider name and a few URLs; Better Auth
 * stores part of it, so it is much smaller than MAX_BODY_BYTES.
 */
export const MAX_AUTH_BODY_BYTES = 2 * 1024;

/**
 * The only Better Auth endpoints that are reachable: what Google sign-in, "who am I" and
 * sign-out need. An allowlist, so a library upgrade cannot publish a new endpoint by itself.
 * Anything else under /api/auth/* (list-sessions, get-access-token, update-user, ...) is a 404.
 */
const AUTH_ENDPOINTS = [
  ["POST", "/api/auth/sign-in/social"],
  ["GET", "/api/auth/callback/google"],
  ["POST", "/api/auth/callback/google"],
  ["GET", "/api/auth/get-session"],
  ["POST", "/api/auth/sign-out"],
  // Where a failed OAuth flow lands when no errorCallbackURL was given.
  ["GET", "/api/auth/error"],
] as const;

export function createApp(db: Db, auth?: Auth, cache?: CachePort) {
  const app = new OpenAPIHono();
  app.onError(globalErrorHandler);
  app.notFound((c) => c.json(NOT_FOUND_BODY, 404));
  // Before every route (/api/auth/* too): an oversized body is never parsed.
  app.use(
    "*",
    bodyLimit({ maxSize: MAX_BODY_BYTES, onError: (c) => c.json(PAYLOAD_TOO_LARGE_BODY, 413) }),
  );
  app.use(
    "/api/auth/*",
    bodyLimit({
      maxSize: MAX_AUTH_BODY_BYTES,
      onError: (c) => c.json(PAYLOAD_TOO_LARGE_BODY, 413),
    }),
  );
  // Better Auth owns these (AUTH_ENDPOINTS above).
  // Not in OpenAPI: see Better Auth docs. Optional so tests without auth still build the app.
  if (auth) {
    // Before the handler below: only the allowed fields reach Better Auth.
    app.on("POST", "/api/auth/sign-in/social", socialSignInBody);
    for (const [method, path] of AUTH_ENDPOINTS) {
      app.on(method, path, (c) => auth.handler(c.req.raw));
    }
    app.route(API_BASE, createMeRoutes(auth));
    app.route(API_BASE, createListResultsRoutes(db, auth));
    app.route(API_BASE, createClaimResultRoutes(db, auth));
  }
  // Public: the questions of the test.
  app.route(API_BASE, createListQuestionsRoutes());
  // Guests and signed-in users both use these: the session is optional (no auth → guest only).
  app.route(API_BASE, createSubmitTestRoutes(db, auth));
  app.route(API_BASE, createGetResultRoutes(db, auth, cache));
  // Sharing gets "who is asking" injected (it never imports identity), like the CachePort above.
  app.route(API_BASE, createShareRoutes(db, createViewerReader(auth)));
  // Public: a share link opens for anyone with the token, no session involved.
  app.route(API_BASE, createShareViewRoutes(db));
  // Compare: the asker proves their own result like POST /share (injected reader, no identity import).
  app.route(API_BASE, createShareCompareRoutes(db, createViewerReader(auth)));
  return app;
}
