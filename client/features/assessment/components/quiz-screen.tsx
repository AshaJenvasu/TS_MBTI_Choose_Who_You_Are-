"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { questionsQuery } from "@/features/assessment/api/questions-query";
import { orderQuestions } from "@/features/assessment/hooks/question-order";
import {
  answeredCount,
  canSubmit,
  firstUnansweredIndex,
  remainingCount,
} from "@/features/assessment/hooks/quiz-progress";
import { issueRevealTicket } from "@/features/assessment/hooks/reveal-ticket";
import { useQuizDraft } from "@/features/assessment/hooks/use-quiz-draft";
import { useSubmitAnswers } from "@/features/assessment/hooks/use-submit-answers";
import type { Answers } from "@/features/assessment/schemas/draft-answers.schema";
import { LoadingStatus } from "./loading-status";
import { QuizNav } from "./quiz-nav";
import { QuizNotice } from "./quiz-notice";
import { QuizProgressBar } from "./quiz-progress-bar";
import { QuizQuestion } from "./quiz-question";

type Question = { id: number; scene: string; left: string; right: string };

export function QuizScreen() {
  const { data, isPending, refetch, isFetching } = useQuery(questionsQuery);

  // Questions already here win over a failed reload in the background (e.g. coming back to the
  // tab): react-query keeps `data` and sets `isError`, and the quiz must keep going. The error
  // page is only for when there are no questions at all.
  let content: React.ReactNode;
  if (isPending) {
    content = <LoadingStatus message="กำลังโหลดคำถาม…" />;
  } else if (!data) {
    content = (
      <QuizNotice
        message="โหลดคำถามไม่สำเร็จ ลองอีกครั้งนะ"
        onRetry={() => refetch()}
        retrying={isFetching}
      />
    );
  } else if (data.questions.length === 0) {
    content = (
      <QuizNotice
        message="ตอนนี้ยังไม่มีคำถาม ลองอีกครั้งนะ"
        onRetry={() => refetch()}
        retrying={isFetching}
      />
    );
  } else {
    content = <QuizSession questions={data.questions} />;
  }

  return (
    <main className="mx-auto w-full max-w-112 px-4 py-4 md:py-12">
      <h1 className="sr-only">แบบทดสอบ</h1>
      {content}
    </main>
  );
}

/** Answers + the saved draft. Mounted once the questions are here, so ids are known. */
function QuizSession({ questions }: { questions: readonly Question[] }) {
  const ordered = useMemo(() => orderQuestions(questions), [questions]);
  const ids = useMemo(() => ordered.map((question) => question.id), [ordered]);
  const { answers, ready, setAnswer } = useQuizDraft(ids);

  if (!ready) return <LoadingStatus message="กำลังโหลดคำถาม…" />;
  return <QuizPlay ordered={ordered} answers={answers} onAnswer={setAnswer} />;
}

type QuizPlayProps = {
  ordered: readonly Question[];
  answers: Answers;
  onAnswer: (id: number, value: number) => void;
};

/**
 * The card on screen. `byPick`: it came by itself after a pick, so the focus goes to its heading.
 * `announcement`: what the live region says, set only when the card changes.
 */
type Place = { index: number; byPick: boolean; announcement: string };

function QuizPlay({ ordered, answers, onAnswer }: QuizPlayProps) {
  // Starts where the reader stopped. It is read once: answering does not move it, a pick's
  // timer or the buttons do.
  const [place, setPlace] = useState<Place>(() => ({
    index: firstUnansweredIndex(answers, ordered),
    byPick: false,
    announcement: "",
  }));
  const { index } = place;
  const go = (to: number, byPick: boolean) =>
    setPlace({
      index: to,
      byPick,
      announcement: `ไพ่ใบที่ ${to + 1} · ตอบแล้ว ${answeredCount(answers, ordered)}/${ordered.length}`,
    });
  const router = useRouter();
  const { submit, sending, showFailure, failures } = useSubmitAnswers((resultId) => {
    issueRevealTicket(resultId);
    router.push(`/result/${resultId}`);
  });
  // The reader pressed send at the bottom of the page, the error is at the top: bring it into view.
  const failedNotice = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (failures > 0) failedNotice.current?.scrollIntoView?.({ block: "nearest" });
  }, [failures]);
  const question = ordered[index];
  if (!question) return null;

  return (
    // Fades in as a whole, so arriving from the door is not a hard cut.
    <div className="flex flex-col gap-4 md:gap-8 motion-safe:animate-[quiz-enter_300ms_ease-out]">
      {showFailure && (
        <div ref={failedNotice} className="scroll-mt-4">
          <QuizNotice
            message={
              sending
                ? "กำลังส่งคำตอบอีกครั้ง…"
                : "ส่งคำตอบไม่สำเร็จ คำตอบของคุณยังอยู่ ลองส่งอีกครั้งนะ"
            }
            onRetry={() => submit(answers, ordered)}
            retrying={sending}
            retryLabel="ส่งอีกครั้ง"
          />
        </div>
      )}
      <QuizProgressBar
        answered={answeredCount(answers, ordered)}
        total={ordered.length}
        position={index + 1}
      />
      <QuizQuestion
        key={question.id}
        question={question}
        value={answers[question.id]}
        onChange={(value) => onAnswer(question.id, value)}
        // The send took the answers as they were: until it fails, no answer and no card changes,
        // also not by a pick that is still waiting to move on.
        onAdvance={!sending && index < ordered.length - 1 ? () => go(index + 1, true) : undefined}
        focusHeading={place.byPick}
        disabled={sending}
      />
      {/* Outside the keyed question, so the region is already there when its words change. */}
      <p aria-live="polite" className="sr-only">
        {place.announcement}
      </p>
      <QuizNav
        canGoBack={!sending && index > 0}
        canGoNext={!sending && index < ordered.length - 1}
        onBack={() => go(index - 1, false)}
        onNext={() => go(index + 1, false)}
        canSubmit={canSubmit(answers, ordered)}
        remaining={remainingCount(answers, ordered)}
        onSubmit={() => submit(answers, ordered)}
        sending={sending}
      />
    </div>
  );
}
