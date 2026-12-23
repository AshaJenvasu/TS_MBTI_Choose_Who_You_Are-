import { useEffect, useEffectEvent, useReducer } from "react";
import { browserStorage } from "./browser-storage";
import { DOOR_MS, nextDoorPhase } from "./door-phase";
import { takeDoorPlay } from "./door-session";
import { prefersReducedMotion, SKIP_KEYS } from "./show-control";

/** The intro door. `onEnter` runs once, when the reader is in. */
export function useDoor(onEnter: () => void) {
  const [phase, dispatch] = useReducer(nextDoorPhase, "idle");
  const entered = useEffectEvent(onEnter);

  useEffect(() => {
    if (phase === "entered") entered();
    if (phase !== "playing") return;
    const timer = setTimeout(() => dispatch("enter"), DOOR_MS);
    // On the window: the button that had the focus is gone while the door plays.
    const onKeyDown = (event: KeyboardEvent) => {
      if (!SKIP_KEYS.has(event.key)) return;
      event.preventDefault();
      // A repeat is the key that opened the door, still held down.
      if (!event.repeat) dispatch("enter");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [phase]);

  return {
    phase,
    open: () => {
      const play = !prefersReducedMotion() && takeDoorPlay(browserStorage("sessionStorage"));
      dispatch(play ? "open" : "enter");
    },
    enter: () => dispatch("enter"),
  };
}
