import { type Dichotomy, ITEMS_PER_AXIS } from "./question-bank";
import { likertToWeight } from "./scoring";

/** Largest |net score| of one axis: 9 items per axis × weight ±2 (answer 5 → +2). */
export const MAX_NET_SCORE = ITEMS_PER_AXIS * likertToWeight(5);

export type Breakdown = { ei: number; sn: number; tf: number; jp: number };

/**
 * Net axis score (-MAX_NET_SCORE..+MAX_NET_SCORE, -18..+18) → % of the axis's first letter
 * (E/S/T/J), an integer 0..100.
 * The only place this formula lives: submit and result detail both call it.
 *
 * Rounding is symmetric around 50 (ties round away from 50), so mirror leanings always show
 * mirror numbers. With ±18 no whole net lands on a .5 tie (net · 100/36), so today it
 * gives the same numbers as Math.round; it matters again if the number of items changes
 * (with ±12, +3 → 63 and -3 → 37, where plain Math.round gave 38, i.e. I 62%).
 * -18/0/+18 land on 0/50/100 exactly; only net 0 gives 50, so the % never
 * contradicts the letter (ties go to E/S/T/J in scoring.ts).
 */
export function netScoreToPercentage(net: number): number {
  const raw = ((net + MAX_NET_SCORE) / (2 * MAX_NET_SCORE)) * 100; // 0..100
  const offset = raw - 50;
  const roundedOffset = Math.sign(offset) * Math.round(Math.abs(offset));
  return 50 + roundedOffset;
}

/** All four axes: net scores → % of each first letter. */
export function toBreakdown(net: Record<Dichotomy, number>): Breakdown {
  return {
    ei: netScoreToPercentage(net.EI),
    sn: netScoreToPercentage(net.SN),
    tf: netScoreToPercentage(net.TF),
    jp: netScoreToPercentage(net.JP),
  };
}
