export type TokenReader = Pick<Storage, "getItem">;
export type TokenWriter = Pick<Storage, "setItem">;

/** One key per result: doing the quiz again must not overwrite the token of an older result. */
export function guestTokenKey(resultId: string): string {
  return `mbti:guest-token:v1:${resultId}`;
}

// Tokens the browser would not keep (storage blocked, missing or full), for this page session only.
// Browser only: the app writes and reads tokens in the browser, never while rendering on the server.
// After a reload they are gone, and the result page then says "ไม่พบผลนี้" (the reader can redo the quiz).
const sessionTokens = new Map<string, string>();

/** The token of this result: the saved one, else the one kept for this page session, else null. */
export function readGuestToken(storage: TokenReader | null, resultId: string): string | null {
  if (storage) {
    try {
      const saved = storage.getItem(guestTokenKey(resultId));
      if (saved) return saved;
    } catch {
      // Fall through to the session copy.
    }
  }
  return sessionTokens.get(resultId) ?? null;
}

/**
 * Saves the token. When the browser will not keep it, it is held in memory instead, so the result
 * opens right after the send. A failed write never throws.
 */
export function writeGuestToken(
  storage: TokenWriter | null,
  resultId: string,
  token: string,
): void {
  if (storage) {
    try {
      storage.setItem(guestTokenKey(resultId), token);
      return;
    } catch {
      // Blocked or full: keep it in memory below.
    }
  }
  sessionTokens.set(resultId, token);
}

/** Forgets the tokens kept only for this page session. For tests; the app never calls it. */
export function forgetSessionTokens(): void {
  sessionTokens.clear();
}
