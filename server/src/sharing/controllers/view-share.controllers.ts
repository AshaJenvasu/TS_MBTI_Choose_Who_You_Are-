import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import type { Db } from "../../db/client";
import { globalErrorHandler, InternalServerErrorResponse } from "../../errors";
import {
  INVALID_SHARE_TOKEN_BODY,
  InvalidShareTokenResponse,
  SHARE_NOT_FOUND_BODY,
  ShareNotFoundResponse,
} from "../schema/errors";
import { SharedResultViewResponse, ViewShareParams } from "../schema/view-share.schema";
import { ShareNotFoundError, viewShare } from "../services/view-share.services";

/**
 * Public: no readViewer, no header schema, no security. Whatever credentials a visitor sends
 * are never read, so the answer is the same for everyone who has the token.
 */
export function createShareViewRoutes(db: Db) {
  const viewShareRoute = createRoute({
    method: "get",
    path: "/share/{shareToken}",
    tags: ["Sharing"],
    summary: "Open a share link: the anonymous view of the shared result",
    request: { params: ViewShareParams },
    responses: {
      200: {
        description: "The shared result (type, character, house, golden pair) and nothing else",
        content: { "application/json": { schema: SharedResultViewResponse } },
      },
      400: {
        description: "shareToken is not a UUID (INVALID_SHARE_TOKEN)",
        content: { "application/json": { schema: InvalidShareTokenResponse } },
      },
      404: {
        description: "No share link has this token (SHARE_NOT_FOUND)",
        content: { "application/json": { schema: ShareNotFoundResponse } },
      },
      500: {
        description: "Unexpected server error",
        content: { "application/json": { schema: InternalServerErrorResponse } },
      },
    },
  });

  // The only input is the path param: any failed check is a malformed share token.
  const routes = new OpenAPIHono({
    defaultHook: (result, c) => {
      if (!result.success) return c.json(INVALID_SHARE_TOKEN_BODY, 400);
    },
  });

  routes.onError(globalErrorHandler);

  // TODO(security-debt): OWASP API4 — ยังไม่มี rate limit ของ GET /share/:shareToken (ทำพร้อม Cloudflare Rate Limiting ของ submit ก่อน deploy จริง, SD-1)
  return routes.openapi(viewShareRoute, async (c) => {
    const { shareToken } = c.req.valid("param");

    try {
      return c.json(await viewShare(db, shareToken), 200);
    } catch (err) {
      if (err instanceof ShareNotFoundError) return c.json(SHARE_NOT_FOUND_BODY, 404);
      throw err;
    }
  });
}
