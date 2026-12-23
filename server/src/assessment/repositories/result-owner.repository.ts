import { eq } from "drizzle-orm";
import type { Db } from "../../db/client";
import { testResult } from "./schema";

/**
 * What the ownership check needs (id + owner columns) plus the type (S3 compares it),
 * or undefined if no such id.
 */
export async function findResultOwnerById(db: Db, resultId: string) {
  const [row] = await db
    .select({
      id: testResult.id,
      mbtiType: testResult.mbtiType,
      userId: testResult.userId,
      guestToken: testResult.guestToken,
    })
    .from(testResult)
    .where(eq(testResult.id, resultId));
  return row;
}
