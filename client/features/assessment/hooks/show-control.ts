/** What the two shows (the intro door and the card reveal) have in common. */

/** From the press: taps this close to it are the rest of a double tap, not a skip. */
export const TAP_GUARD_MS = 400;

/** The keys that skip a show while it plays. */
export const SKIP_KEYS = new Set(["Enter", " ", "Escape"]);

export function prefersReducedMotion(): boolean {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}
