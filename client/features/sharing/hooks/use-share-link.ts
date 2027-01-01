import { useRef, useState } from "react";
import { createShare, NoResultToShareError } from "@/features/sharing/api/share";

/** `retry`: the request on the way follows a failed one, so the error stays on screen meanwhile. */
export type ShareState =
  | { status: "idle" }
  | { status: "sending"; retry: boolean }
  | { status: "failed" }
  // Asking again cannot help.
  | { status: "no-result" }
  | { status: "ready"; shareToken: string };

/**
 * The share link of one result, asked for only when `share` is called. `readGuestToken` is read at
 * that moment, so the token is never kept in React state.
 *
 * Plain state on purpose: `close` has to take the card away before the next press. A mutation of
 * react-query reports a tick late, and the closed dialog could then be kept for the next answer.
 */
export function useShareLink(resultId: string, readGuestToken: () => string | null) {
  const [state, setState] = useState<ShareState>({ status: "idle" });
  // A second press in the same frame arrives before React shows the pending state.
  const locked = useRef(false);

  async function share() {
    if (locked.current) return;
    locked.current = true;
    setState({ status: "sending", retry: state.status === "failed" });
    try {
      const { shareToken } = await createShare(resultId, readGuestToken());
      setState({ status: "ready", shareToken });
    } catch (error) {
      setState({ status: error instanceof NoResultToShareError ? "no-result" : "failed" });
    } finally {
      locked.current = false;
    }
  }

  return { state, share, close: () => setState({ status: "idle" }) };
}
