/** How two MBTI types relate, as shown by compare (S3). */
export type CompatibilityLabel =
  | "SAME_TYPE"
  | "GOLDEN_PAIR"
  | "COMPATIBLE"
  | "CHALLENGING"
  | "NEUTRAL";

export const COMPATIBILITY_LABELS: readonly CompatibilityLabel[] = [
  "SAME_TYPE",
  "GOLDEN_PAIR",
  "COMPATIBLE",
  "CHALLENGING",
  "NEUTRAL",
];

/** What Assessment's reference data says about (myType, theirType). */
export type TypePairFacts = {
  /** The golden pair of myType. */
  goldenPair: string;
  /** The mbti_type_compatibility row for (myType, theirType), or null when there is none. */
  kind: "compatible" | "challenging" | null;
};

/**
 * Pure: no database, no side effects. Decision order:
 * SAME_TYPE → GOLDEN_PAIR → the compatibility table (COMPATIBLE / CHALLENGING) → NEUTRAL.
 */
export function compatibilityLabel(
  myType: string,
  theirType: string,
  facts: TypePairFacts,
): CompatibilityLabel {
  if (myType === theirType) return "SAME_TYPE";
  if (facts.goldenPair === theirType) return "GOLDEN_PAIR";
  if (facts.kind === "compatible") return "COMPATIBLE";
  if (facts.kind === "challenging") return "CHALLENGING";
  return "NEUTRAL";
}
