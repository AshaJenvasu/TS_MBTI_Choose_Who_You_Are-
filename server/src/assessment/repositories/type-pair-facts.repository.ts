import { and, eq } from "drizzle-orm";
import type { Db } from "../../db/client";
import { mbtiTypeCompatibility, mbtiTypeInfo } from "./schema";

/**
 * Reference data about (myType, theirType), in one query: the golden pair of myType and the
 * mbti_type_compatibility row for the pair (kind null when there is none).
 * undefined if myType is not a known type. No cache.
 */
export async function findTypePairFactsByTypes(db: Db, myType: string, theirType: string) {
  const [row] = await db
    .select({
      goldenPair: mbtiTypeInfo.goldenPairType,
      kind: mbtiTypeCompatibility.kind,
    })
    .from(mbtiTypeInfo)
    .leftJoin(
      mbtiTypeCompatibility,
      and(
        eq(mbtiTypeCompatibility.typeCode, mbtiTypeInfo.typeCode),
        eq(mbtiTypeCompatibility.otherType, theirType),
      ),
    )
    .where(eq(mbtiTypeInfo.typeCode, myType));
  return row;
}
