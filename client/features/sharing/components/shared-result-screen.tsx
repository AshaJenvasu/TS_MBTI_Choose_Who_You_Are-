"use client";

import { useQuery } from "@tanstack/react-query";
import { CircleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { fetchSharedResult, SharedResultError } from "@/features/sharing/api/view-share";
import { pendingShare } from "@/features/sharing/hooks/pending-share-storage";
import { Button } from "@/shared/ui/button";
import { CharacterImage } from "@/shared/ui/character-image";
import { LoadingStatus } from "@/shared/ui/loading-status";
import { Notice } from "@/shared/ui/notice";
import { browserStorage } from "@/shared/utils/browser-storage";
import { readGuestToken } from "@/shared/utils/guest-token-storage";
import { latestResult } from "@/shared/utils/latest-result-storage";
import { SmallCard } from "./small-card";

/** The id of the latest result of this device, when its token is here too. Browser only. */
function myLatestResult(): string | null {
  const storage = browserStorage();
  const id = latestResult.read(storage);
  return id && readGuestToken(storage, id) ? id : null;
}

/** The page a friend opens from a shared link (DESIGN.md, "หน้าแชร์"). */
export function SharedResultScreen({ shareToken }: { shareToken: string }) {
  const router = useRouter();
  const { data, error, isPending, refetch, isFetching } = useQuery({
    queryKey: ["shared-result", shareToken],
    queryFn: () => fetchSharedResult(shareToken),
    // Only the reader asks again: not on a failure, a focused tab or a returning network.
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const dead = !data && error instanceof SharedResultError && error.kind === "not-found";
  useEffect(() => {
    if (dead) pendingShare.forget(browserStorage(), shareToken);
  }, [dead, shareToken]);
  /** Remembered on a press only, so that opening a link alone changes nothing on this device. */
  const toTest = () => {
    pendingShare.write(browserStorage(), shareToken);
    router.push("/");
  };

  let content: React.ReactNode;
  if (isPending) {
    content = <LoadingStatus message="กำลังเปิดไพ่ของเพื่อน…" />;
  } else if (!data) {
    content = dead ? (
      <div role="alert" className="flex flex-col gap-4 rounded-box border border-error bg-base-200 p-4">
        <p className="flex items-start gap-3">
          <CircleAlert aria-hidden="true" className="mt-1 size-5 shrink-0 text-error" />
          <span>ไม่พบลิงก์นี้</span>
        </p>
        <Button onClick={() => router.push("/")}>ไปทำแบบทดสอบ</Button>
      </div>
    ) : (
      <div className="flex flex-col gap-4">
        <Notice message="เปิดลิงก์ไม่สำเร็จ" onRetry={() => refetch()} retrying={isFetching} />
        <Button variant="secondary" onClick={toTest}>
          ไปทำแบบทดสอบ
        </Button>
      </div>
    );
  } else {
    // Read here and not earlier: there is no card while the server renders.
    const mine = myLatestResult();
    content = (
      <div className="flex flex-col gap-3 text-center">
        <h1 className="font-heading text-h1 font-bold">ไพ่ของ Anonymous</h1>
        <SmallCard
          mbtiType={data.mbtiType}
          house={data.house}
          picture={<CharacterImage name={data.character.name} src={data.character.imageUrl} />}
        />
        <p className="font-heading text-h2 font-bold">{data.character.tagline}</p>
        <div>
          <p className="flex flex-wrap items-center justify-center gap-2">
            <span className="font-heading font-bold">คู่ทองของเพื่อน</span>
            <span className="rounded-field border-2 border-base-content px-4 py-1 font-semibold">
              {data.goldenPair}
            </span>
          </p>
          <p className="text-small text-muted">ความเข้ากันนี้ตามความนิยมในชุมชน MBTI</p>
        </div>
        {mine ? (
          <>
            <Button
              onClick={() => {
                // Another tab may have made a newer result since this page was drawn.
                const latest = myLatestResult() ?? mine;
                router.push(
                  `/share/${encodeURIComponent(shareToken)}/compare?result=${encodeURIComponent(latest)}`,
                );
              }}
            >
              เทียบกับผลของฉัน
            </Button>
            <Button variant="secondary" onClick={toTest}>
              ทำแบบทดสอบใหม่
            </Button>
          </>
        ) : (
          <Button onClick={toTest}>ทำแบบทดสอบ แล้วมาเทียบกัน</Button>
        )}
        <p className="text-muted">รู้ว่าคุณกับเพื่อนเข้ากันแค่ไหน</p>
        <section className="flex flex-col gap-2 rounded-box bg-base-200 p-4 text-left">
          <h2 className="font-heading text-h2 font-bold">รู้จักเพื่อนอีกนิด</h2>
          <p>{data.character.body}</p>
        </section>
      </div>
    );
  }

  return (
    <div data-house={data?.house} className="min-h-dvh">
      <main className="mx-auto w-full max-w-120 px-4 py-4 md:py-12">{content}</main>
    </div>
  );
}
