"use client";

import { useEffect, useRef } from "react";
import { type MotionMode, REVEAL_SHOW, type RevealPhase } from "@/features/assessment/hooks/reveal-phase";
import { SKIP_KEYS } from "@/features/assessment/hooks/show-control";
import { MagicCircle } from "./magic-circle";
import { CARD_FRAME } from "./result-card";

type RevealCardProps = {
  phase: RevealPhase;
  motion: MotionMode;
  onFlip: () => void;
  onSkip: () => void;
  children?: React.ReactNode;
};

const STAR = "M27 2l6 19 19 6-19 6-6 19-6-19-19-6 19-6z";

const SPARKLES = [
  "-left-2 top-[4%] size-7",
  "-right-2 top-[2%] size-7 [animation-delay:150ms]",
  "left-1/2 -top-3 size-6 -translate-x-1/2 [animation-delay:200ms]",
  "-left-2 top-[30%] size-5 [animation-delay:300ms]",
  "-right-2 top-[38%] size-6 [animation-delay:100ms]",
  "-left-2 top-[58%] size-6 [animation-delay:400ms]",
  "-right-2 top-[68%] size-5 [animation-delay:250ms]",
];

// Gold only: the house is not known yet. A magic circle is drawn around the middle of the card
// back while a light in its centre grows, slowly and then fast.
function BuildUp() {
  return (
    <span
      data-testid="build-up"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 flex items-center justify-center"
    >
      <span className="absolute size-56 rounded-full bg-[radial-gradient(circle,var(--color-card)_0%,var(--color-primary)_30%,transparent_70%)] animate-[reveal-charge_var(--reveal-build-up)_ease-in_both]" />
      <MagicCircle className="relative w-[112%] shrink-0 *:[stroke-dasharray:1] *:animate-[reveal-draw_var(--reveal-build-up)_ease-in-out_both]" />
    </span>
  );
}

export function RevealCard({ phase, motion, onFlip, onSkip, children }: RevealCardProps) {
  const root = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const front = useRef<HTMLDivElement>(null);
  const { faceUp, playing } = REVEAL_SHOW[phase];
  const charging = phase === "charging";
  const full = motion === "full";

  useEffect(() => {
    if (phase === "ready") back.current?.focus();
    // The card back goes inert: the focus stays here so that the skip keys still arrive.
    if (phase === "charging") root.current?.focus({ preventScroll: true });
    // Skipped in the build-up: the focus is still on the outer box, and goes on to the result.
    const skippedInBuildUp = phase === "done" && document.activeElement === root.current;
    if (phase === "revealing" || skippedInBuildUp) front.current?.focus({ preventScroll: true });
  }, [phase]);

  return (
    <div
      ref={root}
      tabIndex={-1}
      data-reveal={phase}
      className="relative outline-none!"
      onClick={playing ? onSkip : undefined}
      onKeyDown={
        playing
          ? (event) => {
              if (!SKIP_KEYS.has(event.key) || event.repeat) return;
              event.preventDefault();
              onSkip();
            }
          : undefined
      }
    >
      <p role="status" className="sr-only">
        {phase === "waiting" ? "กำลังคัดบ้านให้คุณ…" : phase === "ready" ? "ไพ่พร้อมแล้ว" : ""}
      </p>
      {playing && faceUp && (
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed inset-0 bg-[repeating-conic-gradient(from_0deg_at_50%_40%,var(--color-burst)_0deg_3deg,transparent_3deg_15deg)] [mask-image:radial-gradient(circle_at_50%_40%,transparent_15%,black_40%,transparent_85%)] ${
            full
              ? "z-10 [--color-burst:var(--color-house)] animate-[reveal-burst_var(--reveal-burst)_ease-out_both]"
              : "-z-10 opacity-50"
          }`}
        />
      )}
      {phase === "revealing" && full && (
        <div
          data-testid="flash"
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-20 bg-[color-mix(in_srgb,var(--color-primary)_60%,var(--color-card))] animate-[reveal-flash_var(--reveal-flash)_ease-out_both]"
        />
      )}
      {/* Not on the root: perspective would also hold the fixed burst inside the card. */}
      <div className="perspective-distant">
        <div
          className={[
            "grid transform-3d",
            full && playing && faceUp
              ? "rotate-y-180 transition-transform delay-(--reveal-flash) duration-(--reveal-turn)"
              : "",
          ].join(" ")}
        >
          {phase !== "done" && (
            <button
              ref={back}
              type="button"
              disabled={phase !== "ready"}
              aria-hidden={faceUp || undefined}
              // Inert, not only disabled: a disabled button swallows the tap that should skip.
              inert={faceUp || charging}
              onClick={onFlip}
              className={[
                CARD_FRAME,
                "relative col-start-1 row-start-1 flex h-[calc(100dvh-2rem)] max-h-180 min-h-min flex-col items-center justify-center gap-4 self-start bg-ink px-3.5 py-5 backface-hidden md:h-[calc(100dvh-6rem)]",
                full ? "" : "transition-opacity duration-(--reveal-turn)",
                full && playing ? "animate-[reveal-tremble_var(--reveal-build-up)_ease-in_both]" : "",
                faceUp && !full ? "opacity-0" : "",
              ].join(" ")}
            >
              <span className="flex aspect-3/4 w-full items-center justify-center rounded-[999px_999px_10px_10px] border-4 border-primary bg-[repeating-conic-gradient(from_0deg_at_50%_50%,var(--color-primary)_0deg_3deg,transparent_3deg_15deg)]">
                <svg viewBox="0 0 54 54" aria-hidden="true" className="w-1/3 fill-primary stroke-ink">
                  <path d={STAR} strokeWidth="3" strokeLinejoin="round" />
                </svg>
              </span>
              <span className="font-heading text-h2 font-bold text-primary">
                {phase === "ready" ? "แตะเพื่อพลิกไพ่" : "กำลังคัดบ้าน…"}
              </span>
              {charging && <BuildUp />}
            </button>
          )}
          {children && (
            <div
              ref={front}
              tabIndex={-1}
              aria-hidden={!faceUp || undefined}
              inert={!faceUp}
              className={[
                "col-start-1 row-start-1 outline-none! backface-hidden",
                full && phase !== "done" ? "rotate-y-180" : "",
                full ? "" : "transition-opacity duration-(--reveal-turn)",
                faceUp || full ? "" : "opacity-0",
              ].join(" ")}
            >
              {children}
            </div>
          )}
        </div>
      </div>
      {phase === "celebrating" && full && (
        <div data-testid="sparkles" aria-hidden="true" className="pointer-events-none absolute inset-0">
          {SPARKLES.map((place) => (
            <svg
              key={place}
              viewBox="0 0 54 54"
              className={`absolute ${place} fill-(--color-house) stroke-ink animate-[reveal-sparkle_var(--reveal-celebrate)_ease-in-out_both]`}
            >
              <path d={STAR} strokeWidth="4" strokeLinejoin="round" />
            </svg>
          ))}
        </div>
      )}
    </div>
  );
}
