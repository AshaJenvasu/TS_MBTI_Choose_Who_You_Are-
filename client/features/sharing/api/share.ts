import { CreateShareResponse } from "@/features/sharing/schemas/create-share.schema";
import { REQUEST_TIMEOUT_MS } from "@/shared/utils/request-timeout";

/**
 * One request, never repeated here: the reader decides whether to ask again. Every failure is the
 * same to the reader, so there is one kind of error. The guest token goes in the X-Guest-Token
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
  if (!res.ok) throw new Error(`Server answered ${res.status}`);
  return CreateShareResponse.parse(await res.json());
}
