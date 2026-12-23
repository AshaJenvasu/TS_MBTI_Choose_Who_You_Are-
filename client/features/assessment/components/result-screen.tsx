"use client";

import { useQuery } from "@tanstack/react-query";
import { CircleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { fetchResult, ResultFetchError } from "@/features/assessment/api/result";
import { browserStorage } from "@/features/assessment/hooks/browser-storage";
import { readGuestToken } from "@/features/assessment/hooks/guest-token-storage";
import { REVEAL_SHOW, revealStyle } from "@/features/assessment/hooks/reveal-phase";
import { useReveal } from "@/features/assessment/hooks/use-reveal";
import { Button } from "@/shared/ui/button";
import { AxisBreakdown } from "./axis-breakdown";
import { CompatibilityTypes } from "./compatibility-types";
import { LoadingStatus } from "./loading-status";
import { MagicCircle } from "./magic-circle";
import { QuizNotice } from "./quiz-notice";
import { ResultCard } from "./result-card";
import { RevealCard } from "./reveal-card";

export function ResultScreen({ resultId }: { resultId: string }) {
  const router = useRouter();
  const { data, error, isPending, refetch, isFetching } = useQuery({
    queryKey: ["result", resultId],
    // The token is read when the request is made (in the browser), never kept in the key or the URL.
    queryFn: () => fetchResult(resultId, readGuestToken(browserStorage(), resultId)),
    retry: false, // the reader has a retry button; silent retries would only look like a hang
  });
  const reveal = useReveal(resultId, data !== undefined);
  const { faceUp, playing, name } = REVEAL_SHOW[reveal.phase];
  const full = reveal.motion === "full";
  // The house colour is out but still spreading: the page stays dark and the circle carries it.
  const splashing = data !== undefined && full && faceUp && playing;
  const card = (
    <RevealCard
      phase={reveal.phase}
      motion={reveal.motion}
      onFlip={reveal.flip}
      onSkip={reveal.skip}
    >
      {data && (
        <ResultCard
          mbtiType={data.mbtiType}
          character={data.character}
          house={data.house}
          onImageSettled={reveal.imageSettled}
          nameStamp={full ? name : "shown"}
          overPicture={
            full && reveal.phase === "celebrating" ? (
              <MagicCircle data-testid="spin-circle" className="w-full animate-[reveal-spin_var(--reveal-celebrate)_ease-out_both]" />
            ) : undefined
          }
        />
      )}
    </RevealCard>
  );

  // A result already on screen wins over a failed reload in the background (e.g. coming back to the
  // tab): react-query keeps `data` and sets the error, and the result must stay. The error page is
  // only for when there is no result at all.
  let content: React.ReactNode;
  if (isPending) {
    content = reveal.phase === "done" ? <LoadingStatus message="กำลังโหลดผล…" /> : card;
  } else if (!data) {
    content =
      error instanceof ResultFetchError && error.kind === "not-found" ? (
        <div
          role="alert"
          className="flex flex-col gap-4 rounded-box border border-error bg-base-200 p-4"
        >
          <p className="flex items-start gap-3">
            <CircleAlert aria-hidden="true" className="mt-1 size-5 shrink-0 text-error" />
            <span>ไม่พบผลนี้</span>
          </p>
          <Button onClick={() => router.push("/quiz")}>ไปทำแบบทดสอบ</Button>
        </div>
      ) : (
        <QuizNotice
          message="โหลดผลไม่สำเร็จ ลองอีกครั้งนะ"
          onRetry={() => refetch()}
          retrying={isFetching}
        />
      );
  } else {
    content = (
      <div className="flex flex-col gap-8">
        {card}
        {faceUp && (
          <>
            <AxisBreakdown mbtiType={data.mbtiType} breakdown={data.breakdown} />
            <CompatibilityTypes
              goldenPair={data.goldenPair}
              compatibleTypes={data.compatibleTypes}
              challengingTypes={data.challengingTypes}
              pairReasons={data.pairReasons}
            />
          </>
        )}
      </div>
    );
  }

  return (
    <div
      data-house={data && faceUp ? data.house : undefined}
      className={`isolate min-h-dvh overflow-x-clip ${splashing ? "bg-base-100!" : ""}`}
      style={playing ? (revealStyle(reveal.timing) as React.CSSProperties) : undefined}
    >
      {splashing && (
        <div
          data-testid="splash"
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 -z-20 bg-(--color-house-page) animate-[reveal-splash_var(--reveal-splash)_ease-out_both]"
        />
      )}
      {splashing && (
        // The card covers almost the whole phone screen: the same colour also passes over it, once.
        <div data-testid="wave" aria-hidden="true" className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center overflow-hidden">
          <div className="size-[150vmax] shrink-0 rounded-full bg-[radial-gradient(closest-side,transparent_55%,var(--color-house)_82%,transparent)] animate-[reveal-wave_var(--reveal-splash)_ease-out_both]" />
        </div>
      )}
      <main className="mx-auto w-full max-w-112 px-4 py-4 md:py-12">{content}</main>
    </div>
  );
}
