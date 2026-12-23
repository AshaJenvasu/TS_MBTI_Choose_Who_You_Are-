import { eq } from "drizzle-orm";
import type { ShareVerifiedResultId } from "../../assessment/public";
import type { Db } from "../../db/client";
import { shareLink } from "./schema";

/**
 * INSERT ... ON CONFLICT (result_id) DO NOTHING RETURNING token: one atomic statement.
 * Returns the new token, or undefined when the result already has a link (nothing written).
 * A concurrent insert of the same result_id waits for the other transaction, then does nothing.
 */
export async function insertShareLinkIfAbsent(db: Db, resultId: string, token: string) {
  const [row] = await db
    .insert(shareLink)
    .values({ resultId, token })
    .onConflictDoNothing({ target: shareLink.resultId })
    .returning({ token: shareLink.token });
  return row?.token;
}

/**
 * The result behind a share token, or undefined if no link has this token.
 * The ONLY place that casts to ShareVerifiedResultId: the id comes from the share_link row
 * found by its token, which is exactly the proof findResultAfterShareTokenCheck requires.
 */
export async function findResultIdByToken(
  db: Db,
  token: string,
): Promise<ShareVerifiedResultId | undefined> {
  const [row] = await db
    .select({ resultId: shareLink.resultId })
    .from(shareLink)
    .where(eq(shareLink.token, token));
  return row ? (row.resultId as ShareVerifiedResultId) : undefined;
}

/** The token of the result's existing link, or undefined. */
export async function findShareTokenByResultId(db: Db, resultId: string) {
  const [row] = await db
    .select({ token: shareLink.token })
    .from(shareLink)
    .where(eq(shareLink.resultId, resultId));
  return row?.token;
}
