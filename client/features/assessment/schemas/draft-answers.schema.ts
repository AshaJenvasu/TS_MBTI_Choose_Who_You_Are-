import { z } from "zod";

// v2 (CONTENT-3): the 36 two-sided questions. v1 held answers to the 24 one-sided sentences,
// where 1-5 meant disagree..agree: never read again, so it cannot fill in the new quiz.
export const DRAFT_STORAGE_KEY = "mbti:quiz-draft:v2";
export const DRAFT_VERSION = 2;

/** Answers by question id. 1 = leans to the left side the most … 5 = to the right side the most. */
export type Answers = Record<number, number>;

export const AnswerValue = z.number().int().min(1).max(5);

// Entries stay `unknown` here: one bad entry must not throw the whole draft away (see readDraft).
export const StoredDraft = z.object({
  version: z.literal(DRAFT_VERSION),
  answers: z.record(z.string(), z.unknown()),
});
