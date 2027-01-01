import { CreateShareResponse } from "@/features/sharing/schemas/create-share.schema";
import { REQUEST_TIMEOUT_MS } from "@/shared/utils/request-timeout";

/** The error codes that asking again cannot change: the server will not show this reader the result. */
const NO_RESULT_CODES: readonly unknown[] = ["RESULT_NOT_FOUND", "INVALID_RESULT_ID", "AUTH_REQUIRED"];

/** `no-result`: one of the codes above. Every other failure is a plain Error: trying again may work. */
export class NoResultToShareError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NoResultToShareError";
  }
}

/**
 * One request, never repeated here: the reader decides whether to ask again. The guest token goes in the X-Guest-Token
 * header only; without one, no header is sent and the session cookie is what speaks.
 */
export async function createShare(resultId: string, guestToken: string | null): Promise<CreateShareResponse> {
  const res = await fetch("/api/share", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(guestToken ? { "X-Guest-Token": guestToken } : {}),
    },
    body: JSON.stringify({ resultId }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: { code?: unknown } } | null;
    const message = `Server answered ${res.status}`;
    throw NO_RESULT_CODES.includes(body?.error?.code) ? new NoResultToShareError(message) : new Error(message);
  }
  return CreateShareResponse.parse(await res.json());
}
