import { useEffect, useRef } from "react";
import { TAP_GUARD_MS } from "./show-control";

/**
 * The click handler of a show that a tap skips, or `undefined` while nothing plays.
 * A double tap on the button must not skip the show it started. The time covers iOS Safari,
 * which counts every tap as the first; the count covers a slow mouse double click.
 */
export function useTapSkip(playing: boolean, skip: () => void) {
  const ready = useRef(false);
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => {
      ready.current = true;
    }, TAP_GUARD_MS);
    return () => {
      clearTimeout(timer);
      ready.current = false;
    };
  }, [playing]);

  if (!playing) return undefined;
  return (event: { detail: number }) => {
    if (ready.current && event.detail < 2) skip();
  };
}
