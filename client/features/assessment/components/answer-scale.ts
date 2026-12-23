/**
 * The five steps, as DESIGN.md names them, in value order: the scale is drawn left to right,
 * value 1 next to the left side and 5 next to the right side, so the words ซ้าย/ขวา stay true.
 * The value is what the server will get.
 */
export const ANSWER_SCALE = [
  { value: 1, label: "เอนฝั่งซ้ายมาก" },
  { value: 2, label: "ค่อนไปซ้าย" },
  { value: 3, label: "กลางๆ" },
  { value: 4, label: "ค่อนไปขวา" },
  { value: 5, label: "เอนฝั่งขวามาก" },
] as const;
