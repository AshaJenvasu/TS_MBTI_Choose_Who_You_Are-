import { z } from "@hono/zod-openapi";
// The shared response pieces come through Assessment's published API (rule sharing-to-assessment-only-via-public).
import { Character, House } from "../../assessment/public";

export const ViewShareParams = z.object({
  shareToken: z.uuid().openapi({
    param: { name: "shareToken", in: "path" },
    description: "Public token of a share link (UUID), from POST /share",
  }),
});

/** Same field names and shapes as GET /results/{resultId}, and nothing else (anonymous). */
export const SharedResultViewResponse = z
  .object({
    mbtiType: z.string().length(4),
    character: Character,
    house: House,
    goldenPair: z.string().length(4).openapi({
      description: "MBTI type code of the golden pair, e.g. ENFP",
    }),
  })
  .openapi("SharedResultView");
