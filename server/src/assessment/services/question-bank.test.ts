import { describe, expect, it } from "vitest";
import { QUESTIONS } from "./question-bank";

const AXES = {
  EI: ["E", "I"],
  SN: ["S", "N"],
  TF: ["T", "F"],
  JP: ["J", "P"],
} as const;

// CONTENT-3: the pole of every id, from the approved table (pole = the letter of the RIGHT side).
// Written out here, not derived from the bank: a pole moved by mistake must fail this file.
const APPROVED_POLES: Record<number, string> = {
  1: "I",
  2: "E",
  3: "I",
  4: "E",
  5: "I",
  6: "E",
  7: "I",
  8: "E",
  9: "I",
  10: "N",
  11: "S",
  12: "N",
  13: "S",
  14: "N",
  15: "S",
  16: "N",
  17: "S",
  18: "N",
  19: "F",
  20: "T",
  21: "F",
  22: "T",
  23: "F",
  24: "T",
  25: "F",
  26: "T",
  27: "F",
  28: "P",
  29: "J",
  30: "P",
  31: "J",
  32: "P",
  33: "J",
  34: "P",
  35: "J",
  36: "P",
};

describe("QUESTIONS", () => {
  it("has 36 questions with fixed ids 1..36 in order", () => {
    expect(QUESTIONS.map((q) => q.id)).toEqual(Array.from({ length: 36 }, (_, i) => i + 1));
  });

  it("has exactly 9 questions per axis, laid out by axis: 1-9 EI, 10-18 SN, 19-27 TF, 28-36 JP", () => {
    for (const axis of Object.keys(AXES)) {
      expect(QUESTIONS.filter((q) => q.dichotomy === axis)).toHaveLength(9);
    }
    expect(QUESTIONS.map((q) => q.dichotomy)).toEqual(
      (["EI", "SN", "TF", "JP"] as const).flatMap((axis) => Array<string>(9).fill(axis)),
    );
  });

  it("only uses the two letters of its own axis as pole", () => {
    for (const q of QUESTIONS) {
      expect(AXES[q.dichotomy]).toContain(q.pole);
    }
  });

  it("every id has the approved pole", () => {
    expect(Object.fromEntries(QUESTIONS.map((q) => [q.id, q.pole]))).toEqual(APPROVED_POLES);
  });

  it("splits every axis 5:4: odd positions point to the second letter, even ones to the first", () => {
    for (const [axis, [first, second]] of Object.entries(AXES)) {
      const poles = QUESTIONS.filter((q) => q.dichotomy === axis).map((q) => q.pole);
      expect(poles).toEqual([second, first, second, first, second, first, second, first, second]);
      expect(poles.filter((p) => p === second)).toHaveLength(5);
      expect(poles.filter((p) => p === first)).toHaveLength(4);
    }
  });

  it("has a non-empty scene, left and right for every question", () => {
    for (const q of QUESTIONS) {
      expect(q.scene.trim().length, `scene ${q.id}`).toBeGreaterThan(0);
      expect(q.left.trim().length, `left ${q.id}`).toBeGreaterThan(0);
      expect(q.right.trim().length, `right ${q.id}`).toBeGreaterThan(0);
    }
  });
});
