import { CompareResponse, MyResultResponse } from "@/features/sharing/schemas/compare.schema";
import { REQUEST_TIMEOUT_MS } from "@/shared/utils/request-timeout";

/**
 * `no-link`: there is no such share link. `no-result`: the server will not show this reader that
 * result. `unavailable`: anything else; trying again may work.
 */
export class CompareError extends Error {
  constructor(
    readonly kind: "no-link" | "no-result" | "unavailable",
    message: string,
  ) {
    super(message);
    this.name = "CompareError";
  }
}

/** The error codes of the compare and result routes that asking again cannot change (ADR-006). */
const COMPARE_CODES: Record<string, CompareError["kind"]> = {
  SHARE_NOT_FOUND: "no-link",
  INVALID_SHARE_TOKEN: "no-link",
  RESULT_NOT_FOUND: "no-result",
  INVALID_RESULT_ID: "no-result",
  AUTH_REQUIRED: "no-result",
};

/** The token goes in the X-Guest-Token header only, never in the address. */
async function ask(url: string, guestToken: string): Promise<Response> {
  try {
    return await fetch(url, {
      headers: { "X-Guest-Token": guestToken },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new CompareError("unavailable", "Could not reach the server");
  }
}

const unexpected = () => new CompareError("unavailable", "The answer did not have the expected shape");

/** The failure by its error code, never by its status: a bare 404 says nothing about link or result. */
function refused(status: number, body: unknown): CompareError {
  const code = (body as { error?: { code?: unknown } } | null)?.error?.code;
  const kind = typeof code === "string" && Object.hasOwn(COMPARE_CODES, code) ? COMPARE_CODES[code] : undefined;
  return new CompareError(kind ?? "unavailable", `Server answered ${status}`);
}

export async function fetchCompare(
  shareToken: string,
  resultId: string,
  guestToken: string,
): Promise<CompareResponse> {
  const query = new URLSearchParams({ myResultId: resultId });
  const res = await ask(`/api/share/${encodeURIComponent(shareToken)}/compare?${query}`, guestToken);
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) throw refused(res.status, body);
  const parsed = CompareResponse.safeParse(body);
  if (!parsed.success) throw unexpected();
  return parsed.data;
}

export async function fetchMyResult(resultId: string, guestToken: string): Promise<MyResultResponse> {
  const res = await ask(`/api/results/${encodeURIComponent(resultId)}`, guestToken);
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) throw refused(res.status, body);
  const parsed = MyResultResponse.safeParse(body);
  if (!parsed.success) throw unexpected();
  return parsed.data;
}
