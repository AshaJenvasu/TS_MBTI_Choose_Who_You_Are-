import { z } from "zod";

// What the page needs of POST /api/test/submit (server: assessment/schema/submit-test.schema.ts).
// The rest of the body is ignored: the result page reads GET /api/results/{resultId} instead.
// guestToken is optional on purpose: a signed-in user (Epic 2) gets null and no token is kept.
export const SubmitTestResponse = z.object({
  resultId: z.uuid(),
  guestToken: z.string().min(1).nullish(),
});
export type SubmitTestResponse = z.infer<typeof SubmitTestResponse>;

/** One answer as the server wants it. */
export type SubmitAnswer = { questionId: number; value: number };
