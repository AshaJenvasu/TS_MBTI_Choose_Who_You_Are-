import { describe, expect, it } from "vitest";
import * as errors from "./errors";

// S1 AC9 / decision 13: Sharing owns the error bodies of /share/*. Same JSON shape as the
// rest of the API ({ error: { code, message } }), locked letter by letter against literals.
// No import of assessment or identity here: the literals are the contract.
const EXPECTED = {
  RESULT_NOT_FOUND_BODY: { error: { code: "RESULT_NOT_FOUND", message: "Result not found" } },
  AUTH_REQUIRED_BODY: {
    error: { code: "AUTH_REQUIRED", message: "X-Guest-Token header is required" },
  },
  INVALID_RESULT_ID_BODY: {
    error: { code: "INVALID_RESULT_ID", message: "resultId must be a valid UUID" },
  },
  // Malformed JSON body of POST /share: same shape as POST /test/submit's INVALID_ANSWERS case.
  INVALID_JSON_BODY: {
    error: { code: "INVALID_RESULT_ID", message: "Request body must be valid JSON" },
  },
  SHARE_NOT_FOUND_BODY: { error: { code: "SHARE_NOT_FOUND", message: "Share link not found" } },
  INVALID_SHARE_TOKEN_BODY: {
    error: { code: "INVALID_SHARE_TOKEN", message: "shareToken must be a valid UUID" },
  },
} as const;

const bodies = errors as unknown as Record<string, unknown>;

describe("sharing error bodies — AC9 locked against the agreed literals", () => {
  it.each(Object.entries(EXPECTED))("%s", (name, body) => {
    expect(bodies[name]).toEqual(body);
  });
});
