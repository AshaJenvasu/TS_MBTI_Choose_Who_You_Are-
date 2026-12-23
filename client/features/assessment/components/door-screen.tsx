"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { questionsQuery } from "@/features/assessment/api/questions-query";
import { DOOR_MS } from "@/features/assessment/hooks/door-phase";
import { useDoor } from "@/features/assessment/hooks/use-door";
import { Button } from "@/shared/ui/button";
import { MagicDoor } from "./magic-door";

export function DoorScreen() {
  const router = useRouter();
  const { phase, open, enter } = useDoor(() => router.push("/quiz"));
  const idle = phase === "idle";
  // Loaded behind the still door, so the quiz can follow the show at once.
  const queryClient = useQueryClient();
  useEffect(() => {
    router.prefetch("/quiz");
    void queryClient.prefetchQuery(questionsQuery);
  }, [router, queryClient]);
  // Hidden, not removed: the door must not move when the words around it go.
  const words = `transition-[opacity,visibility] duration-200 ${idle ? "" : "invisible opacity-0"}`;

  return (
    <main
      data-door={phase}
      style={{ "--door-ms": `${DOOR_MS}ms` } as React.CSSProperties}
      // A tap anywhere skips the show, but not the second half of a double click on the button.
      onClick={
        phase === "playing"
          ? (event) => {
              if (event.detail < 2) enter();
            }
          : undefined
      }
      // Clipped here, at full width: the show is far bigger than the screen.
      className="isolate flex min-h-dvh flex-col items-center justify-center gap-3 overflow-clip px-4 py-4 text-center *:max-w-104"
    >
      {phase !== "entered" && (
        // Its own ground: the light of the hall passes behind the button.
        <div className="relative z-20 flex w-full justify-end">
          <span className="rounded-field bg-base-100">
            <Button variant="secondary" onClick={enter}>
              ข้าม
            </Button>
          </span>
        </div>
      )}
      <h1 className={`font-heading text-h1 font-bold ${words}`}>โรงเรียนเวทมนตร์</h1>
      <MagicDoor phase={phase} />
      <div inert={!idle} className={`flex w-full flex-col gap-3 ${words}`}>
        <p className="text-muted">ผนึกจะคลายเมื่อคุณพร้อม</p>
        <Button onClick={open}>คลายผนึก</Button>
      </div>
    </main>
  );
}
