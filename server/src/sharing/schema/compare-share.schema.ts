import { z } from "@hono/zod-openapi";
import { COMPATIBILITY_LABELS } from "../services/compatibility-label";

export const CompareShareParams = z.object({
  shareToken: z.uuid().openapi({
    param: { name: "shareToken", in: "path" },
    description: "Public token of a share link (UUID), from POST /share",
  }),
});

export const CompareShareQuery = z.object({
  myResultId: z.uuid().openapi({
    param: { name: "myResultId", in: "query" },
    description: "id of the asker's own result (UUID), proven by X-Guest-Token or the session",
  }),
});

// Hono lowercases header names before validating, so the key must be lowercase.
// An empty value fails min(1) → 400 AUTH_REQUIRED, same as GET /results/:resultId.
export const CompareShareHeaders = z.object({
  "x-guest-token": z.string().min(1).optional().openapi({
    description:
      "Guest token of myResultId (X-Guest-Token). Takes priority over the session cookie when both are sent.",
  }),
});

export const CompareShareResponse = z
  .object({
    label: z.enum(COMPATIBILITY_LABELS as [string, ...string[]]).openapi({
      description: "SAME_TYPE → GOLDEN_PAIR → COMPATIBLE / CHALLENGING (table) → NEUTRAL",
    }),
    myType: z.string().length(4),
    theirType: z.string().length(4),
  })
  .openapi("CompareShareResponse");
