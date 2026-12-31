"use client";

import { useQuery } from "@tanstack/react-query";
import { CircleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { fetchSharedResult, SharedResultError } from "@/features/sharing/api/view-share";
import { Button } from "@/shared/ui/button";
import { CharacterImage } from "@/shared/ui/character-image";
import { LoadingStatus } from "@/shared/ui/loading-status";
import { Notice } from "@/shared/ui/notice";
import { SmallCard } from "./small-card";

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

  let content: React.ReactNode;
  if (isPending) {
    content = <LoadingStatus message="กำลังเปิดไพ่ของเพื่อน…" />;
  } else if (!data) {
    content =
      error instanceof SharedResultError && error.kind === "not-found" ? (
        <div role="alert" className="flex flex-col gap-4 rounded-box border border-error bg-base-200 p-4">
          <p className="flex items-start gap-3">
            <CircleAlert aria-hidden="true" className="mt-1 size-5 shrink-0 text-error" />
            <span>ไม่พบลิงก์นี้</span>
          </p>
          <Button onClick={() => router.push("/")}>ไปทำแบบทดสอบ</Button>
        </div>
      ) : (
        <Notice message="เปิดลิงก์ไม่สำเร็จ" onRetry={() => refetch()} retrying={isFetching} />
      );
  } else {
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
        <Button onClick={() => router.push("/")}>ทำแบบทดสอบ แล้วมาเทียบกัน</Button>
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
