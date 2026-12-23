import { describe, expect, it } from "vitest";
import { answeredCount, canSubmit, firstUnansweredIndex, remainingCount } from "./quiz-progress";

const questions = Array.from({ length: 36 }, (_, i) => ({ id: i + 1 }));
const everyAnswer = Object.fromEntries(questions.map((q) => [q.id, 3]));

describe("answeredCount / remainingCount", () => {
  it("counts the answers that belong to a question", () => {
    expect(answeredCount({ 1: 3, 2: 5 }, questions)).toBe(2);
    expect(remainingCount({ 1: 3, 2: 5 }, questions)).toBe(34);
  });

  it("does not count an answer whose id is not in the list", () => {
    expect(answeredCount({ 1: 3, 999: 4 }, questions)).toBe(1);
    expect(remainingCount({ 999: 4 }, questions)).toBe(36);
  });

  it("is 0 and the full total when nothing is answered", () => {
    expect(answeredCount({}, questions)).toBe(0);
    expect(remainingCount({}, questions)).toBe(36);
  });
});

describe("canSubmit", () => {
  it("is false until every question has an answer", () => {
    expect(canSubmit({}, questions)).toBe(false);
    const missingOne = { ...everyAnswer };
    delete missingOne[36];
    expect(canSubmit(missingOne, questions)).toBe(false);
  });

  it("is true when all 36 are answered", () => {
    expect(canSubmit(everyAnswer, questions)).toBe(true);
  });

  it("is false for an empty list (nothing to submit)", () => {
    expect(canSubmit({}, [])).toBe(false);
  });
});

describe("firstUnansweredIndex", () => {
  const ordered = [{ id: 1 }, { id: 10 }, { id: 19 }, { id: 28 }];

  it("points at the first question without an answer, in the shown order", () => {
    expect(firstUnansweredIndex({ 1: 2, 10: 4 }, ordered)).toBe(2);
    expect(firstUnansweredIndex({ 10: 4 }, ordered)).toBe(0);
  });

  it("points at the last question when everything is answered", () => {
    expect(firstUnansweredIndex({ 1: 1, 10: 1, 19: 1, 28: 1 }, ordered)).toBe(3);
  });

  it("is 0 for an empty list", () => {
    expect(firstUnansweredIndex({}, [])).toBe(0);
  });
});
