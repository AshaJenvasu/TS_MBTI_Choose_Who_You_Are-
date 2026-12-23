import {
  findOwnedResult,
  findResultAfterShareTokenCheck,
  findTypePairFacts,
} from "../../assessment/public";
import type { Db } from "../../db/client";
import { findResultIdByToken } from "../repositories/share-link.repository";
import { type CompatibilityLabel, compatibilityLabel } from "./compatibility-label";
import { type ShareViewer, ShareResultNotFoundError } from "./create-share.services";
import { ShareNotFoundError } from "./view-share.services";

/** Neither a guest token nor a session: the asker has no proof of any result. */
export class CompareAuthRequiredError extends Error {
  constructor() {
    super("X-Guest-Token header is required");
  }
}

export type CompareShareResponse = {
  label: CompatibilityLabel;
  myType: string;
  theirType: string;
};

/**
 * Compares the asker's own result (myResultId) with the result behind a share link.
 * Order: proof → share token → owner of myResultId → their type → reference data → label.
 * Read-only throughout (no transaction needed: nothing is written, and every input row is
 * stable reference data or a result that cannot be deleted while it has a link).
 */
export async function compareShare(
  db: Db,
  shareToken: string,
  myResultId: string,
  viewer: ShareViewer | null,
): Promise<CompareShareResponse> {
  if (!viewer) throw new CompareAuthRequiredError();

  const theirResultId = await findResultIdByToken(db, shareToken);
  if (theirResultId === undefined) throw new ShareNotFoundError();

  // Missing and someone else's look the same (API1): the same error, the same 404 body.
  const mine = await findOwnedResult(db, myResultId, viewer);
  if (!mine) throw new ShareResultNotFoundError();

  const theirs = await findResultAfterShareTokenCheck(db, theirResultId);
  // Should never happen (share_link.result_id is an FK with ON DELETE RESTRICT): a 500, not a 404.
  if (!theirs) throw new Error("share_link points at a result that could not be loaded");

  const facts = await findTypePairFacts(db, mine.mbtiType, theirs.mbtiType);
  // A type from the database that is missing from the reference data: a 500, never a fake label.
  if (!facts) throw new Error(`no reference data for MBTI type ${mine.mbtiType}`);

  return {
    label: compatibilityLabel(mine.mbtiType, theirs.mbtiType, facts),
    myType: mine.mbtiType,
    theirType: theirs.mbtiType,
  };
}
