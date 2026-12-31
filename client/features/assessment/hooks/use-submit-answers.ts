import { useMutation } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { submitAnswers } from "@/features/assessment/api/submit-test";
import type { Answers } from "@/features/assessment/schemas/draft-answers.schema";
import { browserStorage } from "@/shared/utils/browser-storage";
import { clearDraft } from "./draft-storage";
import { writeGuestToken } from "@/shared/utils/guest-token-storage";
import { latestResult } from "@/shared/utils/latest-result-storage";

type HasId = { id: number };

/**
 * Sends the answers once per press. On success: keep the guest token and id of this result, clear the
 * saved draft, then tell the screen where to go. On failure: change nothing (answers and draft
 * stay) and do not retry; the reader presses again.
 */
export function useSubmitAnswers(onSubmitted: (resultId: string) => void) {
  // A second press in the same frame arrives before React shows the pending state.
  const locked = useRef(false);
  const [failures, setFailures] = useState(0);
  const mutation = useMutation({
    mutationFn: submitAnswers,
    onSuccess: ({ resultId, guestToken }) => {
      const storage = browserStorage();
      if (guestToken) {
        writeGuestToken(storage, resultId, guestToken);
        latestResult.write(storage, resultId);
      }
      clearDraft(storage);
      onSubmitted(resultId);
    },
    onError: () => {
      locked.current = false;
      setFailures((count) => count + 1);
    },
  });

  function submit(answers: Answers, questions: readonly HasId[]) {
    if (locked.current) return;
    locked.current = true;
    const body = questions
      .map((question) => ({ questionId: question.id, value: answers[question.id] }))
      .filter((answer): answer is { questionId: number; value: number } => answer.value !== undefined)
      .sort((a, b) => a.questionId - b.questionId);
    mutation.mutate(body);
  }

  return {
    submit,
    /** Busy from the press until the page changes (a success keeps the button busy while it goes). */
    sending: mutation.isPending || mutation.isSuccess,
    showFailure: failures > 0 && !mutation.isSuccess,
    /** Grows by one on every failed send, so a screen can react to each failure (even two in a row). */
    failures,
  };
}
