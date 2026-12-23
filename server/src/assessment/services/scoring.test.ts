import { describe, expect, it } from "vitest";
import { QUESTIONS } from "./question-bank";
import { calculateMbtiType, likertToWeight, scoreAxes } from "./scoring";

// Question bank layout (ids are fixed): 1-9 EI, 10-18 SN, 19-27 TF, 28-36 JP.
// Every question has a left and a right side; pole = the letter of the RIGHT side.
// Inside each axis, 5 items point to the second letter (I/N/F/P) at positions 1,3,5,7,9
// and 4 items point to the first letter (E/S/T/J) at positions 2,4,6,8.
// value 5 = leans right the most (toward the pole), value 1 = leans left the most (the other letter).
// Per axis: net = (sum of weights on first-letter items) - (sum on second-letter items).
//   net > 0 -> first letter, net < 0 -> second letter, net = 0 -> first letter.
// weight = value - 3.

/** Builds the 36 answers from 4 groups of 9 values, one group per axis, in id order. */
const answers = (...groups: [number[], number[], number[], number[]]) =>
  groups.flat().map((value, i) => ({ questionId: i + 1, value }));

const NEUTRAL = [3, 3, 3, 3, 3, 3, 3, 3, 3];
const all = (value: number) =>
  answers(
    ...([0, 1, 2, 3].map(() => Array<number>(9).fill(value)) as [
      number[],
      number[],
      number[],
      number[],
    ]),
  );

describe("likertToWeight", () => {
  it.each([
    [1, -2],
    [2, -1],
    [3, 0],
    [4, 1],
    [5, 2],
  ])("maps answer %i to weight %i", (value, weight) => {
    expect(likertToWeight(value)).toBe(weight);
  });
});

describe("calculateMbtiType — the side an answer leans to", () => {
  it("leaning right (5) on an item whose right side is a first letter pushes toward it", () => {
    // EI: id 2 (pos 2, pole E) = 5 -> E +2 -> net +2 -> E
    const set = answers([3, 5, 3, 3, 3, 3, 3, 3, 3], NEUTRAL, NEUTRAL, NEUTRAL);
    expect(scoreAxes(set).EI).toBe(2);
    expect(calculateMbtiType(set)).toBe("ESTJ");
  });

  it("leaning right (5) on an item whose right side is a second letter pushes toward it", () => {
    // EI: id 1 (pos 1, pole I) = 5 -> I +2 -> net -2 -> I
    const set = answers([5, 3, 3, 3, 3, 3, 3, 3, 3], NEUTRAL, NEUTRAL, NEUTRAL);
    expect(scoreAxes(set).EI).toBe(-2);
    expect(calculateMbtiType(set)).toBe("ISTJ");
  });

  it("5 on an item with pole F pushes toward F", () => {
    // TF: id 19 (pos 1, pole F) = 5 -> F +2 -> net -2 -> F
    expect(QUESTIONS.find((q) => q.id === 19)?.pole).toBe("F");
    const set = answers(NEUTRAL, NEUTRAL, [5, 3, 3, 3, 3, 3, 3, 3, 3], NEUTRAL);
    expect(scoreAxes(set).TF).toBe(-2);
    expect(calculateMbtiType(set)).toBe("ESFJ");
  });

  it("leaning left on a first-letter item pushes toward the other letter", () => {
    // EI: id 4 (pos 4, pole E) = 2 -> E -1 -> net -1 -> I
    const set = answers([3, 3, 3, 2, 3, 3, 3, 3, 3], NEUTRAL, NEUTRAL, NEUTRAL);
    expect(scoreAxes(set).EI).toBe(-1);
    expect(calculateMbtiType(set)).toBe("ISTJ");
  });

  it("leaning left on a second-letter item pushes toward the other letter", () => {
    // EI: id 5 (pos 5, pole I) = 2 -> I -1 -> net = 0 - (-1) = +1 -> E
    const set = answers([3, 3, 3, 3, 2, 3, 3, 3, 3], NEUTRAL, NEUTRAL, NEUTRAL);
    expect(scoreAxes(set).EI).toBe(1);
    expect(calculateMbtiType(set)).toBe("ESTJ");
  });

  it("applies the same direction on every axis", () => {
    // second-letter items = 5 (+2 each, 5 items = +10), first-letter items = 1 (-2 each, 4 items = -8)
    const toSecond = [5, 1, 5, 1, 5, 1, 5, 1, 5];
    expect(scoreAxes(answers(toSecond, toSecond, toSecond, toSecond))).toEqual({
      EI: -18,
      SN: -18,
      TF: -18,
      JP: -18,
    });
    expect(calculateMbtiType(answers(toSecond, toSecond, toSecond, toSecond))).toBe("INFP");

    // first-letter items = 5 (+8), second-letter items = 1 (-10) -> net +18
    const toFirst = [1, 5, 1, 5, 1, 5, 1, 5, 1];
    expect(calculateMbtiType(answers(toFirst, toFirst, toFirst, toFirst))).toBe("ESTJ");
  });
});

describe("calculateMbtiType — uniform answers (5:4 split)", () => {
  it("answering 5 everywhere is not a tie: the 5 second-letter items outweigh the 4", () => {
    // per axis: first +2*4 = +8, second +2*5 = +10, net 8 - 10 = -2
    expect(scoreAxes(all(5))).toEqual({ EI: -2, SN: -2, TF: -2, JP: -2 });
    expect(calculateMbtiType(all(5))).toBe("INFP");
  });

  it("answering 1 everywhere is not a tie: first letter wins every axis", () => {
    // per axis: first -2*4 = -8, second -2*5 = -10, net -8 - (-10) = +2
    expect(scoreAxes(all(1))).toEqual({ EI: 2, SN: 2, TF: 2, JP: 2 });
    expect(calculateMbtiType(all(1))).toBe("ESTJ");
  });

  it("answering 3 everywhere (middle) falls back to ESTJ on purpose", () => {
    expect(scoreAxes(all(3))).toEqual({ EI: 0, SN: 0, TF: 0, JP: 0 });
    expect(calculateMbtiType(all(3))).toBe("ESTJ");
  });
});

describe("calculateMbtiType — ties default to E/S/T/J", () => {
  it("a non-trivial exact tie (second +1, first +1 -> net 0) picks E", () => {
    const set = answers([4, 4, 3, 3, 3, 3, 3, 3, 3], NEUTRAL, NEUTRAL, NEUTRAL);
    expect(scoreAxes(set).EI).toBe(0);
    expect(calculateMbtiType(set)).toBe("ESTJ");
  });

  it("net -1 is enough to pick the second letter", () => {
    // EI: I item (pos 1) = 4 -> I +1 -> net -1 -> I
    const set = answers([4, 3, 3, 3, 3, 3, 3, 3, 3], NEUTRAL, NEUTRAL, NEUTRAL);
    expect(scoreAxes(set).EI).toBe(-1);
    expect(calculateMbtiType(set)).toBe("ISTJ");
  });
});

describe("calculateMbtiType — hand-computed full 36-answer sets", () => {
  // first = positions 2,4,6,8 · second = positions 1,3,5,7,9 · net = first - second
  it("set 1 -> ENFP", () => {
    // EI [4,2,3,3,4,5,3,4,2]: first 2,3,5,4 = -1+0+2+1 = 2; second 4,3,4,3,2 = 1+0+1+0-1 = 1; net 2-1 = +1 -> E
    // SN [4,2,5,1,3,2,3,3,4]: first 2,1,2,3 = -1-2-1+0 = -4; second 4,5,3,3,4 = 1+2+0+0+1 = 4; net -4-4 = -8 -> N
    // TF [5,5,4,2,2,1,3,4,3]: first 5,2,1,4 = 2-1-2+1 = 0; second 5,4,2,3,3 = 2+1-1+0+0 = 2; net 0-2 = -2 -> F
    // JP [1,3,2,4,3,3,5,2,5]: first 3,4,3,2 = 0+1+0-1 = 0; second 1,2,3,5,5 = -2-1+0+2+2 = 1; net 0-1 = -1 -> P
    const set = answers(
      [4, 2, 3, 3, 4, 5, 3, 4, 2],
      [4, 2, 5, 1, 3, 2, 3, 3, 4],
      [5, 5, 4, 2, 2, 1, 3, 4, 3],
      [1, 3, 2, 4, 3, 3, 5, 2, 5],
    );
    expect(scoreAxes(set)).toEqual({ EI: 1, SN: -8, TF: -2, JP: -1 });
    expect(calculateMbtiType(set)).toBe("ENFP");
  });

  it("set 2 (three axes tie) -> ISTJ", () => {
    // EI [5,2,4,1,4,2,3,3,3]: first 2,1,2,3 = -1-2-1+0 = -4; second 5,4,4,3,3 = 2+1+1+0+0 = 4; net -8 -> I
    // SN [4,4,2,2,5,5,1,1,3]: first 4,2,5,1 = 1-1+2-2 = 0; second 4,2,5,1,3 = 1-1+2-2+0 = 0; net 0 -> tie -> S
    // TF [5,5,1,1,3,3,2,2,3]: first 5,1,3,2 = 2-2+0-1 = -1; second 5,1,3,2,3 = 2-2+0-1+0 = -1; net 0 -> tie -> T
    // JP [2,4,4,2,3,5,5,3,3]: first 4,2,5,3 = 1-1+2+0 = 2; second 2,4,3,5,3 = -1+1+0+2+0 = 2; net 0 -> tie -> J
    const set = answers(
      [5, 2, 4, 1, 4, 2, 3, 3, 3],
      [4, 4, 2, 2, 5, 5, 1, 1, 3],
      [5, 5, 1, 1, 3, 3, 2, 2, 3],
      [2, 4, 4, 2, 3, 5, 5, 3, 3],
    );
    expect(scoreAxes(set)).toEqual({ EI: -8, SN: 0, TF: 0, JP: 0 });
    expect(calculateMbtiType(set)).toBe("ISTJ");
  });

  it("set 3 (all axes decided) -> ISFP", () => {
    // EI [5,1,4,2,5,3,3,2,4]: first 1,2,3,2 = -2-1+0-1 = -4; second 5,4,5,3,4 = 2+1+2+0+1 = 6; net -10 -> I
    // SN [1,4,2,5,3,3,2,4,3]: first 4,5,3,4 = 1+2+0+1 = 4; second 1,2,3,2,3 = -2-1+0-1+0 = -4; net +8 -> S
    // TF [4,2,5,3,3,1,4,3,5]: first 2,3,1,3 = -1+0-2+0 = -3; second 4,5,3,4,5 = 1+2+0+1+2 = 6; net -9 -> F
    // JP [5,3,4,2,3,3,4,1,3]: first 3,2,3,1 = 0-1+0-2 = -3; second 5,4,3,4,3 = 2+1+0+1+0 = 4; net -7 -> P
    const set = answers(
      [5, 1, 4, 2, 5, 3, 3, 2, 4],
      [1, 4, 2, 5, 3, 3, 2, 4, 3],
      [4, 2, 5, 3, 3, 1, 4, 3, 5],
      [5, 3, 4, 2, 3, 3, 4, 1, 3],
    );
    expect(scoreAxes(set)).toEqual({ EI: -10, SN: 8, TF: -9, JP: -7 });
    expect(calculateMbtiType(set)).toBe("ISFP");
  });

  it("set 4 (all axes decided) -> ENTJ", () => {
    // EI [1,5,2,4,3,4,3,5,2]: first 5,4,4,5 = 2+1+1+2 = 6; second 1,2,3,3,2 = -2-1+0+0-1 = -4; net +10 -> E
    // SN [5,1,4,2,3,2,4,3,3]: first 1,2,2,3 = -2-1-1+0 = -4; second 5,4,3,4,3 = 2+1+0+1+0 = 4; net -8 -> N
    // TF [2,4,3,5,1,3,4,4,2]: first 4,5,3,4 = 1+2+0+1 = 4; second 2,3,1,4,2 = -1+0-2+1-1 = -3; net +7 -> T
    // JP [3,5,2,4,4,3,1,4,3]: first 5,4,3,4 = 2+1+0+1 = 4; second 3,2,4,1,3 = 0-1+1-2+0 = -2; net +6 -> J
    const set = answers(
      [1, 5, 2, 4, 3, 4, 3, 5, 2],
      [5, 1, 4, 2, 3, 2, 4, 3, 3],
      [2, 4, 3, 5, 1, 3, 4, 4, 2],
      [3, 5, 2, 4, 4, 3, 1, 4, 3],
    );
    expect(scoreAxes(set)).toEqual({ EI: 10, SN: -8, TF: 7, JP: 6 });
    expect(calculateMbtiType(set)).toBe("ENTJ");
  });
});

describe("calculateMbtiType — purity", () => {
  it("is deterministic, ignores answer order, and does not mutate input", () => {
    const set = answers(
      [4, 2, 3, 3, 4, 5, 3, 4, 2],
      [4, 2, 5, 1, 3, 2, 3, 3, 4],
      [5, 5, 4, 2, 2, 1, 3, 4, 3],
      [1, 3, 2, 4, 3, 3, 5, 2, 5],
    );
    const copy = set.map((a) => ({ ...a }));
    const reversed = [...set].reverse();

    expect(calculateMbtiType(set)).toBe(calculateMbtiType(set));
    expect(calculateMbtiType(reversed)).toBe(calculateMbtiType(set));
    expect(set).toEqual(copy);
    expect(set).toHaveLength(QUESTIONS.length);
  });
});
