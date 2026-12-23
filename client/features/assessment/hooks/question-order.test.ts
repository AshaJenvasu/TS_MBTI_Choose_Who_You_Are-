import { describe, expect, it } from "vitest";
import { orderQuestions, QUESTION_COUNT } from "./question-order";

// The server lays the bank out as 4 axes x 9 items in a row (ids 1-9, 10-18, 19-27, 28-36).
// The axis is never sent to the client: this test derives it from the id on its own.
const bank = Array.from({ length: 36 }, (_, i) => ({ id: i + 1 }));
const axisOf = (id: number) => Math.floor((id - 1) / 9);

describe("orderQuestions", () => {
  it("is laid out for 36 questions", () => {
    expect(QUESTION_COUNT).toBe(36);
  });

  it("returns every question exactly once", () => {
    const ids = orderQuestions(bank).map((q) => q.id);
    expect([...ids].sort((a, b) => a - b)).toEqual(bank.map((q) => q.id));
  });

  it("never puts two questions of the same axis next to each other", () => {
    const ordered = orderQuestions(bank);
    for (let i = 1; i < ordered.length; i++) {
      expect(axisOf(ordered[i]!.id), `positions ${i - 1} and ${i}`).not.toBe(
        axisOf(ordered[i - 1]!.id),
      );
    }
  });

  it("takes one item of each axis in turn, in a fixed order", () => {
    expect(orderQuestions(bank).map((q) => q.id)).toEqual([
      1, 10, 19, 28, 2, 11, 20, 29, 3, 12, 21, 30, 4, 13, 22, 31, 5, 14, 23, 32, 6, 15, 24, 33, 7,
      16, 25, 34, 8, 17, 26, 35, 9, 18, 27, 36,
    ]);
  });

  it("is the same on every call", () => {
    expect(orderQuestions(bank)).toEqual(orderQuestions(bank));
  });

  it("does not change its input", () => {
    const copy = bank.map((q) => ({ ...q }));
    orderQuestions(copy);
    expect(copy).toEqual(bank);
  });

  it.each([0, 5, 24, 35, 37])(
    "throws on a list of %i instead of showing it in its original order",
    (length) => {
      expect(() => orderQuestions(bank.concat(bank).slice(0, length))).toThrow(/36/);
    },
  );
});
