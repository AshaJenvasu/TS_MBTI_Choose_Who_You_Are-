import { SharedResultViewResponse } from "@/features/sharing/schemas/view-share.schema";
import { REQUEST_TIMEOUT_MS } from "@/shared/utils/request-timeout";

/** `not-found`: the server says there is no such link. `unavailable`: anything else; trying again may work. */
export class SharedResultError extends Error {
  constructor(
    readonly kind: "not-found" | "unavailable",
    message: string,
  ) {
    super(message);
    this.name = "SharedResultError";
  }
}

/** The error codes that mean there is no such link (ADR-006). A bare 404 says nothing about the link. */
const NO_LINK_CODES: readonly unknown[] = ["SHARE_NOT_FOUND", "INVALID_SHARE_TOKEN"];

/**
 * The link is public: nothing that says who is reading is sent, no header and no cookie. The token
 * comes from the address bar, where anyone can write anything, so it is encoded.
 */
export async function fetchSharedResult(shareToken: string): Promise<SharedResultViewResponse> {
  let res: Response;
  try {
    res = await fetch(`/api/share/${encodeURIComponent(shareToken)}`, {
      credentials: "omit",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new SharedResultError("unavailable", "Could not reach the server");
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const code = (body as { error?: { code?: unknown } } | null)?.error?.code;
    const kind = NO_LINK_CODES.includes(code) ? "not-found" : "unavailable";
    throw new SharedResultError(kind, `Server answered ${res.status}`);
  }
  const parsed = SharedResultViewResponse.safeParse(body);
  if (!parsed.success) throw new SharedResultError("unavailable", "The answer did not have the expected shape");
  return parsed.data;
}
