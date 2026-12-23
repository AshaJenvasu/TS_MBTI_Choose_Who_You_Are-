import { z } from "@hono/zod-openapi";
import { errorBody } from "../../errors";

// Sharing owns the error bodies of /share/*. Same JSON shape as the rest of the API
// ({ error: { code, message } }); the codes shared with Assessment keep the same letters,
// locked by errors.test.ts. Nothing here is imported from assessment or identity.

export const RESULT_NOT_FOUND_BODY = errorBody("RESULT_NOT_FOUND", "Result not found");
export const AUTH_REQUIRED_BODY = errorBody("AUTH_REQUIRED", "X-Guest-Token header is required");
export const INVALID_RESULT_ID_BODY = errorBody(
  "INVALID_RESULT_ID",
  "resultId must be a valid UUID",
);
/** Body that is not JSON: same shape as POST /test/submit (its body code + this message). */
export const INVALID_JSON_BODY = errorBody("INVALID_RESULT_ID", "Request body must be valid JSON");
export const SHARE_NOT_FOUND_BODY = errorBody("SHARE_NOT_FOUND", "Share link not found");
export const INVALID_SHARE_TOKEN_BODY = errorBody(
  "INVALID_SHARE_TOKEN",
  "shareToken must be a valid UUID",
);

export const InvalidShareRequestResponse = z
  .object({
    error: z.object({
      code: z.enum(["INVALID_RESULT_ID", "AUTH_REQUIRED"]),
      message: z.string(),
    }),
  })
  .openapi("InvalidShareRequestResponse");

export const InvalidShareTokenResponse = z
  .object({
    error: z.object({
      code: z.literal("INVALID_SHARE_TOKEN"),
      message: z.string(),
    }),
  })
  .openapi("InvalidShareTokenResponse");

export const ShareNotFoundResponse = z
  .object({
    error: z.object({
      code: z.literal("SHARE_NOT_FOUND"),
      message: z.string(),
    }),
  })
  .openapi("ShareNotFoundResponse");

export const InvalidCompareRequestResponse = z
  .object({
    error: z.object({
      code: z.enum(["INVALID_RESULT_ID", "INVALID_SHARE_TOKEN", "AUTH_REQUIRED"]),
      message: z.string(),
    }),
  })
  .openapi("InvalidCompareRequestResponse");

export const CompareNotFoundResponse = z
  .object({
    error: z.object({
      code: z.enum(["SHARE_NOT_FOUND", "RESULT_NOT_FOUND"]),
      message: z.string(),
    }),
  })
  .openapi("CompareNotFoundResponse");

export const ShareResultNotFoundResponse = z
  .object({
    error: z.object({
      code: z.literal("RESULT_NOT_FOUND"),
      message: z.string(),
    }),
  })
  .openapi("ShareResultNotFoundResponse");
