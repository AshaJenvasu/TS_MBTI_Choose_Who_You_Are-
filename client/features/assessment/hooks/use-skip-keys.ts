import { useEffect, useEffectEvent } from "react";
import { SKIP_KEYS } from "./show-control";

/** Enter, Space and Escape end a show while it plays, wherever the focus is. */
export function useSkipKeys(playing: boolean, onSkip: () => void) {
  const skip = useEffectEvent(onSkip);

  useEffect(() => {
    if (!playing) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!SKIP_KEYS.has(event.key)) return;
      event.preventDefault();
      // A repeat is the key that started the show, still held down.
      if (!event.repeat) skip();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [playing]);
}
