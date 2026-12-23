import { z } from "@hono/zod-openapi";
import { BreakdownSchema } from "./breakdown.schema";
import { Character, House } from "./character.schema";

export const GetResultParams = z.object({
  resultId: z.uuid().openapi({
    param: { name: "resultId", in: "path" },
    description: "id of a test result (UUID)",
  }),
});

// Hono lowercases header names before validating, so the key must be lowercase.
// HTTP header names are case-insensitive: clients can send X-Guest-Token.
// Optional: a signed-in user can send the session cookie instead. An empty value
// still fails min(1) → 400 AUTH_REQUIRED, same as before.
export const GetResultHeaders = z.object({
  "x-guest-token": z.string().min(1).optional().openapi({
    description:
      "Guest token returned by POST /test/submit (X-Guest-Token). Takes priority over the session cookie when both are sent.",
  }),
});

const PairReason = z
  .object({ summary: z.string(), love: z.string(), friend: z.string(), work: z.string() })
  .openapi("PairReason");

export const GetResultResponse = z
  .object({
    mbtiType: z.string().length(4),
    character: Character,
    house: House,
    goldenPair: z.string().length(4).openapi({
      description: "MBTI type code of the golden pair, e.g. ENFP",
    }),
    compatibleTypes: z.array(z.string().length(4)),
    challengingTypes: z.array(z.string().length(4)),
    breakdown: BreakdownSchema,
    pairReasons: z
      .object({ golden: PairReason, compatible: PairReason, challenging: PairReason })
      .nullable()
      .openapi({
        description:
          "Why the golden, compatible and challenging pairs of this type are so; null when the type does not have text for all three",
      }),
  })
  .openapi("GetResultResponse");

export const InvalidGetResultRequestResponse = z
  .object({
    error: z.object({
      code: z.enum(["INVALID_RESULT_ID", "AUTH_REQUIRED"]),
      message: z.string(),
    }),
  })
  .openapi("InvalidGetResultRequestResponse");

export const ResultNotFoundResponse = z
  .object({
    error: z.object({
      code: z.literal("RESULT_NOT_FOUND"),
      message: z.string(),
    }),
  })
  .openapi("ResultNotFoundResponse");
