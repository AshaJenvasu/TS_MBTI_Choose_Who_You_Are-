import { findOwnedResult } from "../../assessment/public";
import type { Db } from "../../db/client";
import {
  findShareTokenByResultId,
  insertShareLinkIfAbsent,
} from "../repositories/share-link.repository";

/** Who is asking, as Sharing sees it (defined here: Sharing has no identity types). */
export type ShareViewer = { guestToken: string } | { userId: string };

/**
 * Reads "who is asking" from a request: injected by app.ts (built by Assessment's
 * createViewerReader), so Sharing never imports identity. null = no proof at all.
 */
export type ReadViewer = (request: {
  guestToken: string | undefined;
  headers: Headers;
}) => Promise<ShareViewer | null>;

/** Missing result or someone else's: one error, so the two cannot be told apart (API1). */
export class ShareResultNotFoundError extends Error {
  constructor() {
    super("Result not found");
  }
}

/**
 * Gets or creates the one link of a result the viewer owns.
 * `created` true → a new row (201); false → the existing link (200).
 * No transaction: the insert is one atomic statement (ON CONFLICT DO NOTHING), and a link is
 * never deleted, so the follow-up select after a conflict always finds the committed row.
 */
export async function createShare(
  db: Db,
  resultId: string,
  viewer: ShareViewer,
): Promise<{ shareToken: string; created: boolean }> {
  const owned = await findOwnedResult(db, resultId, viewer);
  if (!owned) throw new ShareResultNotFoundError();

  const inserted = await insertShareLinkIfAbsent(db, owned.id, crypto.randomUUID());
  if (inserted !== undefined) return { shareToken: inserted, created: true };

  const existing = await findShareTokenByResultId(db, owned.id);
  // Should never happen (conflict means a committed row exists). Never answer with an
  // empty token: throw, and the global handler answers 500.
  if (existing === undefined) {
    throw new Error("share_link: conflict on result_id but no existing row found");
  }
  return { shareToken: existing, created: false };
}
