import { useEffect, useEffectEvent, useReducer } from "react";
import { browserStorage } from "@/shared/utils/browser-storage";
import { DOOR_MS, nextDoorPhase } from "./door-phase";
import { takeDoorPlay } from "./door-session";
import { prefersReducedMotion } from "./show-control";
import { useSkipKeys } from "./use-skip-keys";

/** The intro door. `onEnter` runs once, when the reader is in. */
export function useDoor(onEnter: () => void) {
  const [phase, dispatch] = useReducer(nextDoorPhase, "idle");
  const entered = useEffectEvent(onEnter);

  useEffect(() => {
    if (phase === "entered") entered();
    if (phase !== "playing") return;
    const timer = setTimeout(() => dispatch("enter"), DOOR_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  useSkipKeys(phase === "playing", () => dispatch("enter"));

  return {
    phase,
    open: () => {
      const play = !prefersReducedMotion() && takeDoorPlay(browserStorage("sessionStorage"));
      dispatch(play ? "open" : "enter");
    },
    enter: () => dispatch("enter"),
  };
}
