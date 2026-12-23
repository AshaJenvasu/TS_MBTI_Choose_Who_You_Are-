import {
  AnswerValue,
  type Answers,
  DRAFT_STORAGE_KEY,
  DRAFT_VERSION,
  StoredDraft,
} from "@/features/assessment/schemas/draft-answers.schema";

export type ReadableStorage = Pick<Storage, "getItem">;
export type WritableStorage = Pick<Storage, "setItem">;

/**
 * The saved answers that are still usable. Anything else is dropped without an error: storage that
 * is missing, blocked, unreadable, of another version, or holding ids and values that do not fit.
 */
export function readDraft(storage: ReadableStorage | null, validIds: readonly number[]): Answers {
  if (!storage) return {};

  let raw: string | null;
  try {
    raw = storage.getItem(DRAFT_STORAGE_KEY);
  } catch {
    return {};
  }
  if (raw === null) return {};

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return {};
  }
  const draft = StoredDraft.safeParse(json);
  if (!draft.success) return {};

  const known = new Set(validIds);
  const answers: Answers = {};
  for (const [key, value] of Object.entries(draft.data.answers)) {
    const id = Number(key);
    const answer = AnswerValue.safeParse(value);
    if (known.has(id) && answer.success) answers[id] = answer.data;
  }
  return answers;
}

/** A failed write (blocked or full storage) is swallowed: the quiz goes on in memory. */
export function writeDraft(storage: WritableStorage | null, answers: Answers): void {
  if (!storage) return;
  try {
    storage.setItem(DRAFT_STORAGE_KEY, JSON.stringify({ version: DRAFT_VERSION, answers }));
  } catch {
    // Nothing to do: the draft is a convenience, not the source of truth.
  }
}

/** After a successful send: the answers are now a result, so the next quiz starts empty. */
export function clearDraft(storage: Pick<Storage, "removeItem"> | null): void {
  if (!storage) return;
  try {
    storage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // Nothing to do: a draft left behind is only a convenience gone stale.
  }
}
