const AXES = 4;
const PER_AXIS = 9;

/** The only list length the screen can put in axis order (4 axes x 9). */
export const QUESTION_COUNT = AXES * PER_AXIS;

/**
 * The server sends the 36 questions with each axis in a row (9 + 9 + 9 + 9) and never says which
 * item is on which axis. Taking one item from each block in turn puts four different axes in every
 * run of four and never two of one axis side by side. The order is fixed, so tests can pin it.
 * A list that is not 36 long is not that layout, and showing it as it came would put one axis in
 * a row without anyone noticing: it throws. The response schema (list-questions.schema.ts) turns
 * such a list away first, so the reader sees the load-error notice and never this throw.
 */
export function orderQuestions<T>(questions: readonly T[]): T[] {
  if (questions.length !== QUESTION_COUNT) {
    throw new Error(`orderQuestions needs ${QUESTION_COUNT} questions, got ${questions.length}`);
  }
  return Array.from({ length: questions.length }, (_, position) => {
    const source = (position % AXES) * PER_AXIS + Math.floor(position / AXES);
    return questions[source] as T;
  });
}
