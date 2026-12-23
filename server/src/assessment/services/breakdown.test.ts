import { describe, expect, it } from "vitest";
import { MAX_NET_SCORE, netScoreToPercentage, toBreakdown } from "./breakdown";

// Hand-computed: % of the first letter = 50 + (net / 36 * 100 rounded half away from 50).
// 100/36 = 2.7777…: net n → 50 + n·2.7777… → nearest integer, ties (.5) away from 50.
// With ±18 no whole net lands on a .5 tie (n·100/36 is never k + 0.5).
const EXPECTED: Record<number, number> = {
  [-18]: 0,
  [-17]: 3,
  [-16]: 6,
  [-15]: 8,
  [-14]: 11,
  [-13]: 14,
  [-12]: 17,
  [-11]: 19,
  [-10]: 22,
  [-9]: 25,
  [-8]: 28,
  [-7]: 31,
  [-6]: 33,
  [-5]: 36,
  [-4]: 39,
  [-3]: 42,
  [-2]: 44,
  [-1]: 47,
  0: 50,
  1: 53,
  2: 56,
  3: 58,
  4: 61,
  5: 64,
  6: 67,
  7: 69,
  8: 72,
  9: 75,
  10: 78,
  11: 81,
  12: 83,
  13: 86,
  14: 89,
  15: 92,
  16: 94,
  17: 97,
  18: 100,
};

describe("netScoreToPercentage — AC4 boundary values", () => {
  it("-18 → 0, 0 → 50, +18 → 100, exactly", () => {
    expect(netScoreToPercentage(-18)).toBe(0);
    expect(netScoreToPercentage(0)).toBe(50);
    expect(netScoreToPercentage(18)).toBe(100);
  });

  it("the range is ±18 (9 items per axis × weight ±2)", () => {
    expect(MAX_NET_SCORE).toBe(18);
  });
});

describe("netScoreToPercentage — every possible net score", () => {
  it("covers -MAX_NET_SCORE..+MAX_NET_SCORE, no more and no less", () => {
    expect(
      Object.keys(EXPECTED)
        .map(Number)
        .sort((a, b) => a - b),
    ).toEqual(Array.from({ length: 2 * MAX_NET_SCORE + 1 }, (_, i) => i - MAX_NET_SCORE));
  });

  it.each(Object.entries(EXPECTED).map(([n, p]) => [Number(n), p]))(
    "net %i → %i%%",
    (net, percent) => {
      const result = netScoreToPercentage(net);
      expect(result).toBe(percent);
      // No floating-point leftovers like 99.99999 or 2.7777.
      expect(Number.isInteger(result)).toBe(true);
    },
  );
});

describe("netScoreToPercentage — symmetric rounding", () => {
  it("mirror leanings show mirror numbers: p(n) + p(-n) = 100 for every n", () => {
    for (let n = 0; n <= MAX_NET_SCORE; n++) {
      expect(netScoreToPercentage(n) + netScoreToPercentage(-n)).toBe(100);
    }
  });

  it("rounds to the nearest whole %: +1 → 53 / -1 → 47, +3 → 58 / -3 → 42", () => {
    expect(netScoreToPercentage(1)).toBe(53);
    expect(netScoreToPercentage(-1)).toBe(47);
    expect(netScoreToPercentage(3)).toBe(58);
    expect(netScoreToPercentage(-3)).toBe(42);
  });

  it("only a tie shows 50%, so the % never contradicts the letter", () => {
    for (let n = -MAX_NET_SCORE; n <= MAX_NET_SCORE; n++) {
      if (n !== 0) expect(netScoreToPercentage(n)).not.toBe(50);
      // The letter's side is above 50 (ties go to E/S/T/J in scoring.ts, at exactly 50).
      if (n > 0) expect(netScoreToPercentage(n)).toBeGreaterThan(50);
      if (n < 0) expect(netScoreToPercentage(n)).toBeLessThan(50);
    }
  });
});

describe("toBreakdown", () => {
  it("maps each axis net score to the % of its first letter (E, S, T, J)", () => {
    expect(toBreakdown({ EI: 10, SN: -8, TF: 7, JP: 6 })).toEqual({
      ei: 78,
      sn: 28,
      tf: 69,
      jp: 67,
    });
  });
});
