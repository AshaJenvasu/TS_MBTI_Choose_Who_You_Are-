import { z } from "@hono/zod-openapi";

/** What a client may know about a question. Never its axis or its pole. */
export const Question = z
  .object({
    id: z.number().int().openapi({ description: "Send it back as answers[].questionId" }),
    scene: z.string().openapi({ description: "The situation, shown as the heading" }),
    left: z.string().openapi({ description: "The left side: answer 1 leans here the most" }),
    right: z.string().openapi({ description: "The right side: answer 5 leans here the most" }),
  })
  .openapi("Question");

export const ListQuestionsResponse = z
  .object({ questions: z.array(Question) })
  .openapi("ListQuestionsResponse", { description: "Every question once, in id order" });
