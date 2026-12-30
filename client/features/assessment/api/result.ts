import {
  GetResultResponse,
} from "@/features/assessment/schemas/get-result.schema";
import { REQUEST_TIMEOUT_MS } from "@/shared/utils/request-timeout";

/**
 * `not-found`: the server says this reader cannot see this result (wrong or missing token, no such
 * result, bad id). `unavailable`: anything else (no answer, 5xx, odd body); trying again may work.
 */
export class ResultFetchError extends Error {
  constructor(
    readonly kind: "not-found" | "unavailable",
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "ResultFetchError";
  }
}

const NOT_FOUND_STATUSES = new Set([400, 401, 403, 404]);

/** The token goes in the X-Guest-Token header only: never in the URL (it would reach logs and history). */
export async function fetchResult(
  resultId: string,
  guestToken: string | null,
): Promise<GetResultResponse> {
  let res: Response;
  try {
    res = await fetch(`/api/results/${encodeURIComponent(resultId)}`, {
      headers: guestToken ? { "X-Guest-Token": guestToken } : undefined,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new ResultFetchError("unavailable", "Could not reach the server");
  }
  if (!res.ok) {
    throw new ResultFetchError(
      NOT_FOUND_STATUSES.has(res.status) ? "not-found" : "unavailable",
      `Server answered ${res.status}`,
      res.status,
    );
  }
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new ResultFetchError("unavailable", "The answer was not JSON");
  }
  const parsed = GetResultResponse.safeParse(body);
  if (!parsed.success) {
    throw new ResultFetchError("unavailable", "The answer did not have the expected shape");
  }
  return parsed.data;
}
