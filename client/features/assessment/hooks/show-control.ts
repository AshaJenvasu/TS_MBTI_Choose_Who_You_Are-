/** What the two shows (the intro door and the card reveal) have in common. */

/** The keys that skip a show while it plays. */
export const SKIP_KEYS = new Set(["Enter", " ", "Escape"]);

export function prefersReducedMotion(): boolean {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}
