import { findResultAfterShareTokenCheck } from "../../assessment/public";
import type { Db } from "../../db/client";
import { type SharedResultView, toSharedResultView } from "../acl/shared-result-view";
import { findResultIdByToken } from "../repositories/share-link.repository";

/** No link has this token. */
export class ShareNotFoundError extends Error {
  constructor() {
    super("Share link not found");
  }
}

/**
 * The public view of a shared result. The token is the only proof: no viewer, no owner check.
 * The result is loaded only after the token resolved (ShareVerifiedResultId).
 */
export async function viewShare(db: Db, shareToken: string): Promise<SharedResultView> {
  const resultId = await findResultIdByToken(db, shareToken);
  if (resultId === undefined) throw new ShareNotFoundError();

  const result = await findResultAfterShareTokenCheck(db, resultId);
  // Should never happen (share_link.result_id is an FK with ON DELETE RESTRICT). Not a 404:
  // the link does exist, so answer 500 through the global handler instead of lying.
  if (result === undefined) {
    throw new Error("share_link points at a result that could not be loaded");
  }
  return toSharedResultView(result);
}
