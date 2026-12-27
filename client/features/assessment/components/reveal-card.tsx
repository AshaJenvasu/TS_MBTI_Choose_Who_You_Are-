"use client";

import { useEffect, useRef } from "react";
import {
  type MotionMode,
  REVEAL_SHOW,
  type RevealPhase,
  TAP_GUARD_MS,
} from "@/features/assessment/hooks/reveal-phase";
import { useSkipKeys } from "@/features/assessment/hooks/use-skip-keys";
import { Button } from "@/shared/ui/button";
import { CARD_FRAME } from "./result-card";
import { Afterglow, BuildUp, CardSeal, Confetti, CoreLight, LandingRing, Shards } from "./reveal-effects";

type RevealCardProps = {
  phase: RevealPhase;
  motion: MotionMode;
  /** The show plays on this visit: its still glow stays behind the card afterwards. */
  revealed: boolean;
  onFlip: () => void;
  onSkip: () => void;
  children?: React.ReactNode;
};

export function RevealCard({ phase, motion, revealed, onFlip, onSkip, children }: RevealCardProps) {
  const root = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const front = useRef<HTMLDivElement>(null);
  const { faceUp, playing } = REVEAL_SHOW[phase];
  const charging = phase === "charging";
  const hushed = phase === "hushed";
  const full = motion === "full";
  // The build-up and the hush: the show runs, and the card is still face down.
  const windingUp = playing && !faceUp;

  useEffect(() => {
    if (phase === "ready") back.current?.focus();
    // The card back goes inert: the focus stays here so that the skip keys still arrive.
    if (phase === "charging") root.current?.focus({ preventScroll: true });
    // Skipped before the turn: the focus is still on the outer box, and goes on to the result.
    const skippedInBuildUp = phase === "done" && document.activeElement === root.current;
    if (phase === "revealing" || skippedInBuildUp) front.current?.focus({ preventScroll: true });
  }, [phase]);

  const tapSkips = useRef(false);
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => {
      tapSkips.current = true;
    }, TAP_GUARD_MS);
    return () => {
      clearTimeout(timer);
      tapSkips.current = false;
    };
  }, [playing]);

  // The focus may be on the skip button, which leaves with the show: it is taken back first, so
  // that the effect above can hand it on to the result.
  const skip = () => {
    root.current?.focus({ preventScroll: true });
    onSkip();
  };

  useSkipKeys(playing, skip);

  return (
    <div
      ref={root}
      tabIndex={-1}
      data-reveal={phase}
      className="relative outline-none!"
      // A double tap on the card back must not skip the show it started. The time covers iOS
      // Safari, which counts every tap as the first; the count covers a slow mouse double click.
      onClick={
        playing
          ? (event) => {
              if (tapSkips.current && event.detail < 2) skip();
            }
          : undefined
      }
    >
      <p role="status" className="sr-only">
        {phase === "waiting" ? "กำลังคัดบ้านให้คุณ…" : phase === "ready" ? "ไพ่พร้อมแล้ว" : ""}
      </p>
      {/* Its own handler: it works at once, without the wait of a tap on the card. Not with
          reduced motion, which has no show to skip. */}
      {playing && full && (
        // Its own ground: it has to be read over the dark, the flash and the card.
        <span className="fixed top-3 right-3 z-30 rounded-field bg-base-100">
          <Button
            variant="secondary"
            onClick={(event) => {
              event.stopPropagation();
              skip();
            }}
          >
            ข้าม ›
          </Button>
        </span>
      )}
      {revealed && faceUp && (phase === "celebrating" || phase === "done") && (
        <Afterglow rising={full && phase === "celebrating"} />
      )}
      {charging && <BuildUp />}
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
      {/* Almost dark before the burst: only the light in the middle of the card is left. */}
      {hushed && (
        <div
          data-testid="hush"
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-10 bg-ink animate-[reveal-dim_var(--reveal-hush)_ease-out_both]"
        />
      )}
      {windingUp && <CoreLight squeezing={hushed} />}
      {phase === "revealing" && full && (
        <>
          <Shards />
          <div
            data-testid="flash"
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 z-20 bg-[color-mix(in_srgb,var(--color-primary)_60%,var(--color-card))] animate-[reveal-flash_var(--reveal-flash)_ease-out_both]"
          />
        </>
      )}
      {/* The screen shakes at the burst and at the landing. Only the card is moved: a transform
          around the fixed layers would hold them inside it. */}
      <div
        className={
          full && phase === "revealing"
            ? "animate-[reveal-quake_var(--reveal-flash)_linear_both]"
            : full && phase === "celebrating"
              ? "animate-[reveal-slam_var(--reveal-stamp-delay)_ease-out_both]"
              : ""
        }
      >
        {/* Not on the root: perspective would also hold the fixed burst inside the card. */}
        <div className="perspective-distant">
          <div
            className={[
              "grid transform-3d",
              full && playing && faceUp ? "rotate-y-180" : "",
              full && phase === "revealing"
                ? "animate-[reveal-card_var(--reveal-turn)_cubic-bezier(0.3,0.7,0.4,1)_var(--reveal-flash)_both]"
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
                inert={playing}
                onClick={onFlip}
                className={[
                  CARD_FRAME,
                  "relative col-start-1 row-start-1 flex h-[calc(100dvh-2rem)] max-h-180 min-h-min flex-col items-center justify-center gap-4 self-start bg-ink px-3.5 py-5 backface-hidden md:h-[calc(100dvh-6rem)]",
                  full ? "" : "transition-opacity duration-(--reveal-turn)",
                  full && charging ? "animate-[reveal-tremble_var(--reveal-build-up)_ease-in_both]" : "",
                  full && hushed ? "animate-[reveal-hush_var(--reveal-hush)_ease-out_both]" : "",
                  faceUp && !full ? "opacity-0" : "",
                ].join(" ")}
              >
                <CardSeal lit={full && playing} />
                <span className="font-heading text-h2 font-bold text-primary">
                  {phase === "ready" ? "แตะเพื่อพลิกไพ่" : "กำลังคัดบ้าน…"}
                </span>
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
      </div>
      {phase === "celebrating" && full && (
        <>
          <LandingRing />
          <Confetti />
        </>
      )}
    </div>
  );
}
