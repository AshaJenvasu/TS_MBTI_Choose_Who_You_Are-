/** Reading the storage off `window` can throw (blocked cookies, some private modes). */
export function browserStorage(
  kind: "localStorage" | "sessionStorage" = "localStorage",
): Storage | null {
  try {
    return typeof window === "undefined" ? null : window[kind];
  } catch {
    return null;
  }
}
