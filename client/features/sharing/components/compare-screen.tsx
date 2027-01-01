"use client";

import { useQuery } from "@tanstack/react-query";
import { CircleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CompareError, fetchCompare, fetchMyResult } from "@/features/sharing/api/compare";
import { fetchSharedResult, SharedResultError } from "@/features/sharing/api/view-share";
import { pendingShare } from "@/features/sharing/hooks/pending-share-storage";
import { useShareLink } from "@/features/sharing/hooks/use-share-link";
import type { CompareResponse, MyResultResponse } from "@/features/sharing/schemas/compare.schema";
import { Button } from "@/shared/ui/button";
import { CharacterImage } from "@/shared/ui/character-image";
import { LoadingStatus } from "@/shared/ui/loading-status";
import { Notice } from "@/shared/ui/notice";
import { browserStorage } from "@/shared/utils/browser-storage";
import { readGuestToken } from "@/shared/utils/guest-token-storage";
import { InviteCard } from "./invite-card";
import { LinkWarning } from "./link-warning";
import { PairCards } from "./pair-cards";
import { PairTabs } from "./pair-tabs";
import { ShareNoResult } from "./share-no-result";

type CompareScreenProps = {
  shareToken: string;
  /** The reader's own result, from the address bar: anyone can write anything there. */
  resultId: string | null;
};

/** The words of the seal; a group has its reasons in my result, the other two have a line. */
const LABELS: Record<
  CompareResponse["label"],
  { seal: string; group: "golden" | "compatible" | "challenging" } | { seal: string; line: string }
> = {
  GOLDEN_PAIR: { seal: "คู่ทอง", group: "golden" },
  COMPATIBLE: { seal: "เข้ากันดี", group: "compatible" },
  CHALLENGING: { seal: "ต้องระวัง", group: "challenging" },
  SAME_TYPE: { seal: "ไพ่ใบเดียวกัน", line: "type ตรงกันเป๊ะ เข้าใจกันง่าย แต่อาจพลาดเรื่องเดียวกันด้วย" },
  NEUTRAL: { seal: "ต้องลองรู้จักกัน", line: "ไม่ใช่คู่เด่นและไม่ใช่คู่ต้องระวัง ที่เหลือขึ้นอยู่กับสองคน" },
};

// Only the reader asks again: not on a failure, a focused tab or a returning network.
const ASK_ONCE = { retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false } as const;

/** Read when a request is made, so that the token is never kept in a query key or in state. */
const myToken = (resultId: string) => readGuestToken(browserStorage(), resultId);

/** The token of this result, or the failure that means "no result on this device". */
function withToken<T>(resultId: string, ask: (token: string) => Promise<T>): Promise<T> {
  const token = myToken(resultId);
  return token ? ask(token) : Promise.reject(new CompareError("no-result", "No token for this result"));
}

/** A box with an icon, words and one way on: for the failures that asking again cannot change. */
function DeadEnd({ message, action, onAction }: { message: string; action: string; onAction: () => void }) {
  return (
    <div role="alert" className="flex flex-col gap-4 rounded-box border border-error bg-base-200 p-4">
      <p className="flex items-start gap-3">
        <CircleAlert aria-hidden="true" className="mt-1 size-5 shrink-0 text-error" />
        <span>{message}</span>
      </p>
      <Button onClick={onAction}>{action}</Button>
    </div>
  );
}

/** "แชร์ผลของคุณกลับไป": the same link and invite card as on the result page. */
function ShareBack({ resultId, result }: { resultId: string; result: MyResultResponse }) {
  const share = useShareLink(resultId, () => myToken(resultId));
  const button = useRef<HTMLButtonElement>(null);
  const sending = share.state.status === "sending";

  return (
    <div className="flex flex-col gap-2">
      <p>อยากให้เพื่อนรู้ด้วย?</p>
      <Button ref={button} variant="secondary" loading={sending} onClick={share.share}>
        แชร์ผลของคุณกลับไป
      </Button>
      <LinkWarning />
      {(share.state.status === "failed" || (share.state.status === "sending" && share.state.retry)) && (
        <Notice message="สร้างลิงก์ไม่สำเร็จ ลองอีกครั้งนะ" onRetry={share.share} retrying={sending} />
      )}
      {share.state.status === "no-result" && <ShareNoResult />}
      {share.state.status === "ready" && (
        <InviteCard
          // Built here, after a press: there is always a `location`.
          link={`${location.origin}/share/${share.state.shareToken}`}
          mbtiType={result.mbtiType}
          house={result.house}
          picture={<CharacterImage name={result.character.name} src={result.character.imageUrl} />}
          onClose={() => {
            share.close();
            // Not every browser focuses a button that is tapped, so the dialog cannot do this.
            button.current?.focus();
          }}
        />
      )}
    </div>
  );
}

/** The page that compares the reader's result with the one behind a share link (DESIGN.md, "หน้าเทียบ"). */
export function CompareScreen({ shareToken, resultId }: CompareScreenProps) {
  const router = useRouter();
  // The storage is only there in the browser: the server and the first render do not know yet.
  const [hasToken, setHasToken] = useState<boolean | null>(null);
  useEffect(() => {
    setHasToken(resultId !== null && myToken(resultId) !== null);
  }, [resultId]);
  const id = resultId ?? "";
  // Without a token of this result nothing at all is asked, whatever the link is.
  const enabled = hasToken === true;

  const compare = useQuery({
    queryKey: ["compare", shareToken, id],
    queryFn: () => withToken(id, (token) => fetchCompare(shareToken, id, token)),
    enabled,
    ...ASK_ONCE,
  });
  const mine = useQuery({
    queryKey: ["compare-mine", id],
    queryFn: () => withToken(id, (token) => fetchMyResult(id, token)),
    enabled,
    ...ASK_ONCE,
  });
  const theirs = useQuery({
    queryKey: ["shared-result", shareToken],
    queryFn: () => fetchSharedResult(shareToken),
    enabled,
    ...ASK_ONCE,
  });

  // The reader leaves to get a result: the result page will offer to come back to this link.
  const toTest = () => {
    pendingShare.write(browserStorage(), shareToken);
    router.push("/");
  };
  const toResult = () => router.push(`/result/${encodeURIComponent(id)}`);
  const noResult = <DeadEnd message="ไม่พบผลของคุณในเครื่องนี้" action="ทำแบบทดสอบ" onAction={toTest} />;
  const queries = [compare, mine, theirs];
  const shown = Boolean(compare.data && mine.data && theirs.data);
  const noLink = queries.some(
    ({ error }) =>
      (error instanceof CompareError && error.kind === "no-link") ||
      (error instanceof SharedResultError && error.kind === "not-found"),
  );
  // The link has done its work, or there is no such link.
  useEffect(() => {
    if (shown || noLink) pendingShare.forget(browserStorage(), shareToken);
  }, [shown, noLink, shareToken]);

  let content: React.ReactNode;
  if (hasToken === false) {
    content = noResult;
  } else if (compare.data && mine.data && theirs.data) {
    // What is on screen stays, even if a later reload in the background fails.
    const label = LABELS[compare.data.label];
    const reason = "group" in label ? mine.data.pairReasons?.[label.group] : undefined;
    content = (
      <div className="flex flex-col gap-4 text-center">
        <h1 className="font-heading text-h1 font-bold">คำทำนายของคู่นี้</h1>
        <PairCards
          seal={label.seal}
          mine={{
            mbtiType: compare.data.myType,
            picture: <CharacterImage name={mine.data.character.name} src={mine.data.character.imageUrl} />,
          }}
          theirs={{
            mbtiType: compare.data.theirType,
            picture: <CharacterImage name={theirs.data.character.name} src={theirs.data.character.imageUrl} />,
          }}
        />
        {"line" in label && <p>{label.line}</p>}
        {reason && (
          <>
            <p>{reason.summary}</p>
            <PairTabs reason={reason} />
          </>
        )}
        <p className="text-small text-muted">ความเข้ากันนี้ตามความนิยมในชุมชน MBTI</p>
        <Button onClick={toResult}>ดูผลของฉัน</Button>
        <ShareBack resultId={id} result={mine.data} />
      </div>
    );
  } else if (hasToken === null || queries.some((query) => query.isPending)) {
    content = <LoadingStatus message="กำลังเทียบไพ่…" />;
  } else {
    const errors = queries.map((query) => query.error);
    const lost = errors.some((error) => error instanceof CompareError && error.kind === "no-result");
    if (noLink) {
      content = (
        <DeadEnd
          message="ไม่พบลิงก์นี้"
          action={lost ? "ทำแบบทดสอบ" : "ดูผลของฉัน"}
          // Not `toTest`: a dead link is not one to remember.
          onAction={lost ? () => router.push("/") : toResult}
        />
      );
    } else if (lost) {
      content = noResult;
    } else {
      content = (
        <div className="flex flex-col gap-4">
          <Notice
            message="เทียบไม่สำเร็จ"
            onRetry={() => {
              for (const query of queries) if (query.isError) void query.refetch();
            }}
            retrying={queries.some((query) => query.isFetching)}
          />
          <Button variant="secondary" onClick={toResult}>
            ดูผลของฉัน
          </Button>
        </div>
      );
    }
  }

  return (
    <main className="mx-auto min-h-dvh w-full max-w-120 px-4 py-4 md:py-12">{content}</main>
  );
}
