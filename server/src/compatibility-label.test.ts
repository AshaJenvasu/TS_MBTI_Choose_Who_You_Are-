// S3 AC2-AC4 — the compare label as a pure function, over all 256 type pairs, no database.
// Lives in src/ (not src/sharing/) on purpose: the facts come straight from Assessment's seed
// (seed-data.ts), and the sharing-to-assessment-only-via-public rule checks test files too.
import { describe, expect, it } from "vitest";
import { COMPATIBILITY, MBTI_TYPES } from "./assessment/repositories/seed-data";
import {
  type CompatibilityLabel,
  compatibilityLabel,
  type TypePairFacts,
} from "./sharing/services/compatibility-label";

const TYPES = MBTI_TYPES.map((t) => t.typeCode);
const LABELS = ["SAME_TYPE", "GOLDEN_PAIR", "COMPATIBLE", "CHALLENGING", "NEUTRAL"];

/** The facts for (a, b) exactly as the seed defines them. */
function seedFacts(a: string, b: string): TypePairFacts {
  const goldenPair = MBTI_TYPES.find((t) => t.typeCode === a)!.goldenPairType;
  const row = COMPATIBILITY.find((r) => r.typeCode === a && r.otherType === b);
  return { goldenPair, kind: row?.kind ?? null };
}

const allPairs = TYPES.flatMap((a) => TYPES.map((b) => [a, b] as const));

// DO NOT DELETE these synthetic cases. The real seed never has two conditions true at once
// (no type is its own golden pair, and golden pairs have no table row), so the 256-pair tests
// below cannot catch a wrong decision order. Only these tests do (proven by mutation in S3).
describe("compare label — AC2 decision order", () => {
  it("SAME_TYPE wins over GOLDEN_PAIR and the table (same type, even if the facts say otherwise)", () => {
    expect(compatibilityLabel("ENFP", "ENFP", { goldenPair: "ENFP", kind: "compatible" })).toBe(
      "SAME_TYPE",
    );
  });

  it("GOLDEN_PAIR wins over the table", () => {
    expect(compatibilityLabel("ENFP", "INFJ", { goldenPair: "INFJ", kind: "challenging" })).toBe(
      "GOLDEN_PAIR",
    );
  });

  it("then the table: compatible → COMPATIBLE, challenging → CHALLENGING", () => {
    expect(compatibilityLabel("ENFP", "INFP", { goldenPair: "INFJ", kind: "compatible" })).toBe(
      "COMPATIBLE",
    );
    expect(compatibilityLabel("ENFP", "ISTJ", { goldenPair: "INFJ", kind: "challenging" })).toBe(
      "CHALLENGING",
    );
  });

  it("no row and nothing else → NEUTRAL", () => {
    expect(compatibilityLabel("ENFP", "ENTP", { goldenPair: "INFJ", kind: null })).toBe("NEUTRAL");
  });
});

describe("compare label — AC3 symmetric", () => {
  it("label(A,B) equals label(B,A) for all 256 type pairs (seed facts)", () => {
    // Every pair gets a real code first, or "symmetric" would hold for a function returning nothing.
    const labels = new Set(allPairs.map(([a, b]) => compatibilityLabel(a, b, seedFacts(a, b))));
    for (const label of labels) expect(LABELS).toContain(label);

    const asymmetric = allPairs.filter(
      ([a, b]) =>
        compatibilityLabel(a, b, seedFacts(a, b)) !== compatibilityLabel(b, a, seedFacts(b, a)),
    );
    expect(allPairs).toHaveLength(256);
    expect(asymmetric).toEqual([]);
  });
});

describe("compare label — AC4 pins the seed", () => {
  it("256 pairs → SAME_TYPE 16, GOLDEN_PAIR 16, COMPATIBLE 16, CHALLENGING 64, NEUTRAL 144", () => {
    const counts: Record<string, number> = {};
    for (const [a, b] of allPairs) {
      const label: CompatibilityLabel = compatibilityLabel(a, b, seedFacts(a, b));
      counts[label] = (counts[label] ?? 0) + 1;
    }
    expect(counts).toEqual({
      SAME_TYPE: 16,
      GOLDEN_PAIR: 16,
      COMPATIBLE: 16,
      CHALLENGING: 64,
      NEUTRAL: 144,
    });
  });

  it("COMPATIBLE pairs are exactly the silver pairs: N/S kept, E/I + T/F + J/P flipped, one per type", () => {
    const compatible = allPairs.filter(
      ([a, b]) => compatibilityLabel(a, b, seedFacts(a, b)) === "COMPATIBLE",
    );
    const isSilver = ([a, b]: readonly [string, string]) =>
      a[1] === b[1] && a[0] !== b[0] && a[2] !== b[2] && a[3] !== b[3];
    expect(compatible).toHaveLength(16);
    expect(compatible.filter((p) => !isSilver(p))).toEqual([]);
    for (const t of TYPES) expect(compatible.filter(([a]) => a === t)).toHaveLength(1);
  });

  it("CHALLENGING pairs are exactly the pairs where N/S and T/F both differ (4 per type)", () => {
    const challenging = allPairs.filter(
      ([a, b]) => compatibilityLabel(a, b, seedFacts(a, b)) === "CHALLENGING",
    );
    expect(challenging.filter(([a, b]) => a[1] === b[1] || a[2] === b[2])).toEqual([]);
    for (const t of TYPES) expect(challenging.filter(([a]) => a === t)).toHaveLength(4);
  });

  it("the seed table has 80 rows (16 compatible + 64 challenging) and each row has its reverse", () => {
    expect(COMPATIBILITY).toHaveLength(80);
    const missingReverse = COMPATIBILITY.filter(
      (r) =>
        !COMPATIBILITY.some(
          (x) => x.typeCode === r.otherType && x.otherType === r.typeCode && x.kind === r.kind,
        ),
    );
    expect(missingReverse).toEqual([]);
  });
});
