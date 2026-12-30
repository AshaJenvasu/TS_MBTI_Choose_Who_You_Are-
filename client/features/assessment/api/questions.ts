import { QuestionsResponse } from "@/features/assessment/schemas/list-questions.schema";
import { REQUEST_TIMEOUT_MS } from "@/shared/utils/request-timeout";

/** Why the request failed: no answer at all, a non-2xx answer, or a 2xx body of the wrong shape. */
export class QuestionsFetchError extends Error {
  constructor(
    readonly kind: "network" | "http" | "shape",
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "QuestionsFetchError";
  }
}

// Relative on purpose: the browser calls its own origin and the /api proxy forwards (ADR-007).
const QUESTIONS_PATH = "/api/questions";

export async function fetchQuestions(): Promise<QuestionsResponse> {
  let res: Response;
  try {
    res = await fetch(QUESTIONS_PATH, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  } catch {
    throw new QuestionsFetchError("network", "Could not reach the server");
  }
  if (!res.ok) {
    throw new QuestionsFetchError("http", `Server answered ${res.status}`, res.status);
  }
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new QuestionsFetchError("shape", "Response was not JSON", res.status);
  }
  const parsed = QuestionsResponse.safeParse(body);
  if (!parsed.success) {
    throw new QuestionsFetchError("shape", "Response did not match the expected shape", res.status);
  }
  return parsed.data;
}
