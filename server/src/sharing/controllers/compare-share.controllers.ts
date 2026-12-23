import { createRoute, type Hook, OpenAPIHono } from "@hono/zod-openapi";
import type { Context, Env } from "hono";
import type { Db } from "../../db/client";
import { globalErrorHandler, InternalServerErrorResponse } from "../../errors";
import {
  CompareShareHeaders,
  CompareShareParams,
  CompareShareQuery,
  CompareShareResponse,
} from "../schema/compare-share.schema";
import { SHARE_OPTIONAL_SESSION_SECURITY } from "../schema/create-share.schema";
import {
  AUTH_REQUIRED_BODY,
  CompareNotFoundResponse,
  INVALID_RESULT_ID_BODY,
  INVALID_SHARE_TOKEN_BODY,
  InvalidCompareRequestResponse,
  RESULT_NOT_FOUND_BODY,
  SHARE_NOT_FOUND_BODY,
} from "../schema/errors";
import { CompareAuthRequiredError, compareShare } from "../services/compare-share.services";
import { type ReadViewer, ShareResultNotFoundError } from "../services/create-share.services";
import { ShareNotFoundError } from "../services/view-share.services";

/**
 * defaultHook: bad myResultId (query) → INVALID_RESULT_ID, bad shareToken (param) →
 * INVALID_SHARE_TOKEN, bad X-Guest-Token (header) → AUTH_REQUIRED. zod-openapi validates
 * query → param → header, so that is also the order of these errors.
 */
function compareRequestHook<E extends Env>(
  result: Parameters<Hook<unknown, E, string, Response | undefined>>[0],
  c: Context<E, string>,
): Response | undefined {
  if (result.success) return;
  if (result.target === "query") return c.json(INVALID_RESULT_ID_BODY, 400);
  if (result.target === "param") return c.json(INVALID_SHARE_TOKEN_BODY, 400);
  return c.json(AUTH_REQUIRED_BODY, 400);
}

export function createShareCompareRoutes(db: Db, readViewer: ReadViewer) {
  const compareShareRoute = createRoute({
    method: "get",
    path: "/share/{shareToken}/compare",
    tags: ["Sharing"],
    summary: "Compare your own result with the result behind a share link",
    // Either credential: X-Guest-Token (checked first) or the session cookie.
    security: SHARE_OPTIONAL_SESSION_SECURITY,
    request: { params: CompareShareParams, query: CompareShareQuery, headers: CompareShareHeaders },
    responses: {
      200: {
        description: "The label for (myType, theirType), and the two types; nothing else",
        content: { "application/json": { schema: CompareShareResponse } },
      },
      400: {
        description:
          "myResultId missing or not a UUID (INVALID_RESULT_ID), shareToken not a UUID (INVALID_SHARE_TOKEN), no X-Guest-Token and no valid session or an empty X-Guest-Token (AUTH_REQUIRED). Checked in that order.",
        content: { "application/json": { schema: InvalidCompareRequestResponse } },
      },
      404: {
        description:
          "No share link has this token (SHARE_NOT_FOUND), or myResultId does not exist or is not yours (RESULT_NOT_FOUND, identical for both on purpose)",
        content: { "application/json": { schema: CompareNotFoundResponse } },
      },
      500: {
        description: "Unexpected server error",
        content: { "application/json": { schema: InternalServerErrorResponse } },
      },
    },
  });

  const routes = new OpenAPIHono({ defaultHook: compareRequestHook });

  routes.onError(globalErrorHandler);

  // TODO(security-debt): OWASP API4 — ยังไม่มี rate limit ของ GET /share/:shareToken/compare (ทำพร้อม Cloudflare Rate Limiting ของ submit ก่อน deploy จริง, SD-1)
  return routes.openapi(compareShareRoute, async (c) => {
    const { shareToken } = c.req.valid("param");
    const { myResultId } = c.req.valid("query");
    const { "x-guest-token": guestToken } = c.req.valid("header");

    // Guest token first, then the session user (API1: the owner never comes from the query).
    const viewer = await readViewer({ guestToken, headers: c.req.raw.headers });

    try {
      return c.json(await compareShare(db, shareToken, myResultId, viewer), 200);
    } catch (err) {
      if (err instanceof CompareAuthRequiredError) return c.json(AUTH_REQUIRED_BODY, 400);
      if (err instanceof ShareNotFoundError) return c.json(SHARE_NOT_FOUND_BODY, 404);
      if (err instanceof ShareResultNotFoundError) return c.json(RESULT_NOT_FOUND_BODY, 404);
      throw err;
    }
  });
}
