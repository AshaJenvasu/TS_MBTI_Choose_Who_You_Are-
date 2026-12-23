import { z } from "zod";
import { QUESTION_COUNT } from "@/features/assessment/hooks/question-order";

// Same shape as GET /api/questions (server: assessment/schema/list-questions.schema.ts).
// The list is either empty (the page says there are no questions yet) or exactly 36 long:
// any other length cannot be put in axis order, so it is a failed load, not a quiz.
export const QuestionsResponse = z.object({
  questions: z
    .array(z.object({ id: z.number().int(), scene: z.string(), left: z.string(), right: z.string() }))
    .refine((questions) => questions.length === 0 || questions.length === QUESTION_COUNT, {
      message: `must hold 0 or ${QUESTION_COUNT} questions`,
    }),
});
export type QuestionsResponse = z.infer<typeof QuestionsResponse>;
