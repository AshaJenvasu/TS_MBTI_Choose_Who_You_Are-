import { useCallback, useEffect, useRef, useState } from "react";
import type { Answers } from "@/features/assessment/schemas/draft-answers.schema";
import { browserStorage } from "@/shared/utils/browser-storage";
import { readDraft, writeDraft } from "./draft-storage";

/**
 * The answers of this guest, saved in the browser as they are given.
 * `ready` stays false on the server and in the first render, so the first client render matches
 * the server HTML; the saved answers are read right after mount.
 */
export function useQuizDraft(validIds: readonly number[]) {
  const [state, setState] = useState<{ answers: Answers; ready: boolean }>({
    answers: {},
    ready: false,
  });
  const latest = useRef<Answers>({});
  const idsKey = validIds.join(",");

  // Depends on idsKey, not validIds: a new array with the same ids must not read the draft again.
  useEffect(() => {
    const saved = readDraft(browserStorage(), validIds);
    latest.current = saved;
    setState({ answers: saved, ready: true });
  }, [idsKey]);

  const setAnswer = useCallback((id: number, value: number) => {
    const next = { ...latest.current, [id]: value };
    latest.current = next;
    setState((current) => ({ ...current, answers: next }));
    writeDraft(browserStorage(), next);
  }, []);

  return { answers: state.answers, ready: state.ready, setAnswer };
}
