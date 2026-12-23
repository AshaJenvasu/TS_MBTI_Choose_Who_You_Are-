import { z } from "@hono/zod-openapi";

/**
 * OpenAPI `security` of the /share routes: no credential (`{}`) OR the session cookie.
 * Written here on purpose (Sharing does not import identity). Kept equal to
 * GET /results/{resultId} by the OpenAPI test in src/share-create.test.ts.
 * A plain array type: an inline literal in createRoute breaks c.req.valid() inference.
 */
export const SHARE_OPTIONAL_SESSION_SECURITY: Array<Record<string, string[]>> = [
  {},
  { sessionCookie: [] },
];

export const CreateShareRequest = z
  .object({
    resultId: z.uuid().openapi({ description: "id of the test result to share (UUID)" }),
  })
  .openapi("CreateShareRequest");

// Hono lowercases header names before validating, so the key must be lowercase.
// Optional: the owner can send the session cookie instead. An empty value fails min(1)
// → 400 AUTH_REQUIRED, same as GET /results/:resultId.
export const CreateShareHeaders = z.object({
  "x-guest-token": z.string().min(1).optional().openapi({
    description:
      "Guest token returned by POST /test/submit (X-Guest-Token). Takes priority over the session cookie when both are sent.",
  }),
});

export const CreateShareResponse = z
  .object({
    shareToken: z.uuid().openapi({ description: "Public token of the link (UUID)" }),
  })
  .openapi("CreateShareResponse");
