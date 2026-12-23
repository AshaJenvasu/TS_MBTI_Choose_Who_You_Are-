import { createRoute, type Hook, OpenAPIHono } from "@hono/zod-openapi";
import type { Context, Env } from "hono";
import { HTTPException } from "hono/http-exception";
import type { Db } from "../../db/client";
import {
  globalErrorHandler,
  InternalServerErrorResponse,
  PayloadTooLargeResponse,
  UnsupportedMediaTypeResponse,
} from "../../errors";
import {
  CreateShareHeaders,
  CreateShareRequest,
  CreateShareResponse,
  SHARE_OPTIONAL_SESSION_SECURITY,
} from "../schema/create-share.schema";
import {
  AUTH_REQUIRED_BODY,
  INVALID_JSON_BODY,
  INVALID_RESULT_ID_BODY,
  InvalidShareRequestResponse,
  RESULT_NOT_FOUND_BODY,
  ShareResultNotFoundResponse,
} from "../schema/errors";
import {
  createShare,
  type ReadViewer,
  ShareResultNotFoundError,
} from "../services/create-share.services";

/**
 * defaultHook: a bad X-Guest-Token header → 400 AUTH_REQUIRED, a bad body → 400 INVALID_RESULT_ID.
 * zod-openapi validates the header before the body, so an empty token wins over a bad resultId.
 */
function shareRequestHook<E extends Env>(
  result: Parameters<Hook<unknown, E, string, Response | undefined>>[0],
  c: Context<E, string>,
): Response | undefined {
  if (result.success) return;
  if (result.target === "header") return c.json(AUTH_REQUIRED_BODY, 400);
  return c.json(INVALID_RESULT_ID_BODY, 400);
}

export function createShareRoutes(db: Db, readViewer: ReadViewer) {
  const createShareRoute = createRoute({
    method: "post",
    path: "/share",
    tags: ["Sharing"],
    summary: "Create (or get) the public share link of a result you own",
    // Either credential: X-Guest-Token (checked first) or the session cookie.
    security: SHARE_OPTIONAL_SESSION_SECURITY,
    request: {
      headers: CreateShareHeaders,
      body: {
        required: true,
        content: { "application/json": { schema: CreateShareRequest } },
      },
    },
    responses: {
      201: {
        description: "New link created for this result",
        content: { "application/json": { schema: CreateShareResponse } },
      },
      200: {
        description: "The result already has a link: the same shareToken again",
        content: { "application/json": { schema: CreateShareResponse } },
      },
      400: {
        description:
          "resultId missing or not a UUID, or the body is not JSON (INVALID_RESULT_ID); no X-Guest-Token and no valid session, or an empty X-Guest-Token (AUTH_REQUIRED)",
        content: { "application/json": { schema: InvalidShareRequestResponse } },
      },
      404: {
        description:
          "No such result, or it belongs to someone else (the two look identical on purpose)",
        content: { "application/json": { schema: ShareResultNotFoundResponse } },
      },
      413: {
        description: "Request body is over the size limit",
        content: { "application/json": { schema: PayloadTooLargeResponse } },
      },
      415: {
        description: "Content-Type is not application/json",
        content: { "application/json": { schema: UnsupportedMediaTypeResponse } },
      },
      500: {
        description: "Unexpected server error",
        content: { "application/json": { schema: InternalServerErrorResponse } },
      },
    },
  });

  const routes = new OpenAPIHono({ defaultHook: shareRequestHook });

  // Malformed JSON never reaches the hook: Hono throws a 400 HTTPException (as in POST /test/submit).
  routes.onError((err, c) => {
    if (err instanceof HTTPException && err.status === 400) return c.json(INVALID_JSON_BODY, 400);
    return globalErrorHandler(err, c);
  });

  // TODO(security-debt): OWASP API4 — ยังไม่มี rate limit ของ POST /share (ทำพร้อม Cloudflare Rate Limiting ของ submit ก่อน deploy จริง, SD-1)
  return routes.openapi(createShareRoute, async (c) => {
    const { resultId } = c.req.valid("json");
    const { "x-guest-token": guestToken } = c.req.valid("header");

    // Guest token first, then the session user (API1: the owner never comes from the body).
    const viewer = await readViewer({ guestToken, headers: c.req.raw.headers });
    if (!viewer) return c.json(AUTH_REQUIRED_BODY, 400);

    try {
      const { shareToken, created } = await createShare(db, resultId, viewer);
      return created ? c.json({ shareToken }, 201) : c.json({ shareToken }, 200);
    } catch (err) {
      // Same status and body whether the result is missing or not yours.
      if (err instanceof ShareResultNotFoundError) return c.json(RESULT_NOT_FOUND_BODY, 404);
      throw err;
    }
  });
}
