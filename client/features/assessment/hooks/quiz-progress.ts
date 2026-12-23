import type { Answers } from "@/features/assessment/schemas/draft-answers.schema";

type HasId = { id: number };

export function answeredCount(answers: Answers, questions: readonly HasId[]): number {
  return questions.filter((question) => answers[question.id] !== undefined).length;
}

export function remainingCount(answers: Answers, questions: readonly HasId[]): number {
  return questions.length - answeredCount(answers, questions);
}

export function canSubmit(answers: Answers, questions: readonly HasId[]): boolean {
  return questions.length > 0 && remainingCount(answers, questions) === 0;
}

/** Where to open the quiz: the first question without an answer, or the last one when all are done. */
export function firstUnansweredIndex(answers: Answers, ordered: readonly HasId[]): number {
  const index = ordered.findIndex((question) => answers[question.id] === undefined);
  return index === -1 ? Math.max(ordered.length - 1, 0) : index;
}
