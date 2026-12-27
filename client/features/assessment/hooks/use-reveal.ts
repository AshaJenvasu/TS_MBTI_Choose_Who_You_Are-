import { useCallback, useEffect, useReducer, useState } from "react";
import {
  IMAGE_WAIT_MS,
  type MotionMode,
  nextPhase,
  phaseMs,
  REVEAL_TIMING,
  type RevealPhase,
} from "./reveal-phase";
import { hasRevealTicket, takeRevealTicket } from "./reveal-ticket";
import { prefersReducedMotion } from "./show-control";

/** `revealed`: this visit plays the show, so its glow stays behind the card when it is over. */
type Reveal = { phase: RevealPhase; motion: MotionMode; revealed: boolean };

function start(resultId: string): Reveal {
  if (!hasRevealTicket(resultId)) return { phase: "done", motion: "full", revealed: false };
  return { phase: "waiting", motion: prefersReducedMotion() ? "reduced" : "full", revealed: true };
}

export function useReveal(resultId: string, hasResult: boolean) {
  const [{ phase, motion, revealed }, dispatch] = useReducer(
    (state: Reveal, event: Parameters<typeof nextPhase>[1]) => ({
      ...state,
      phase: nextPhase(state.phase, event),
    }),
    resultId,
    start,
  );
  const timing = REVEAL_TIMING[motion];
  const [minWaitOver, setMinWaitOver] = useState(false);
  const [pictureDone, setPictureDone] = useState(false);
  const waiting = phase === "waiting";

  useEffect(() => {
    takeRevealTicket(resultId);
  }, [resultId]);

  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setMinWaitOver(true), timing.minWaitMs);
    return () => clearTimeout(timer);
  }, [waiting, timing.minWaitMs]);

  useEffect(() => {
    if (!waiting || !hasResult) return;
    const timer = setTimeout(() => setPictureDone(true), IMAGE_WAIT_MS);
    return () => clearTimeout(timer);
  }, [waiting, hasResult]);

  useEffect(() => {
    if (waiting && minWaitOver && hasResult && pictureDone) dispatch("cardReady");
  }, [waiting, minWaitOver, hasResult, pictureDone]);

  useEffect(() => {
    const ms = phaseMs(phase, timing);
    if (ms === null) return;
    const timer = setTimeout(() => dispatch("timeUp"), ms);
    return () => clearTimeout(timer);
  }, [phase, timing]);

  // One short buzz with the flash. A phone without it (iPhone) or a blocked call stays silent.
  useEffect(() => {
    if (phase !== "revealing" || timing.vibrateMs === 0) return;
    try {
      navigator.vibrate?.(timing.vibrateMs);
    } catch {
      // The buzz is decoration: the reveal goes on without it.
    }
  }, [phase, timing]);

  return {
    phase,
    motion,
    revealed,
    timing,
    flip: useCallback(() => dispatch(motion === "full" ? "flip" : "fade"), [motion]),
    skip: useCallback(() => dispatch("skip"), []),
    imageSettled: useCallback(() => setPictureDone(true), []),
  };
}
