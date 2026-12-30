import {
  type SubmitAnswer,
  SubmitTestResponse,
} from "@/features/assessment/schemas/submit-test.schema";
import { REQUEST_TIMEOUT_MS } from "@/shared/utils/request-timeout";

/** Why the send failed: no answer at all, a non-2xx answer, or a 2xx body of the wrong shape. */
export class SubmitFetchError extends Error {
  constructor(
    readonly kind: "network" | "http" | "shape",
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "SubmitFetchError";
  }
}

// Relative on purpose: the browser calls its own origin and the /api proxy forwards (ADR-007).
const SUBMIT_PATH = "/api/test/submit";

/** One request, never repeated here: the reader decides whether to send again. */
export async function submitAnswers(answers: readonly SubmitAnswer[]): Promise<SubmitTestResponse> {
  let res: Response;
  try {
    res = await fetch(SUBMIT_PATH, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ answers }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new SubmitFetchError("network", "Could not reach the server");
  }
  if (!res.ok) {
    throw new SubmitFetchError("http", `Server answered ${res.status}`, res.status);
  }
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new SubmitFetchError("shape", "The answer was not JSON");
  }
  const parsed = SubmitTestResponse.safeParse(body);
  if (!parsed.success) {
    throw new SubmitFetchError("shape", "The answer did not have the expected shape");
  }
  return parsed.data;
}
