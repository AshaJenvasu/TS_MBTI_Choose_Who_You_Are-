import { eq } from "drizzle-orm";
import type { Db } from "../../db/client";
import { character, mbtiTypeInfo, testResult } from "./schema";

/**
 * What a shared link may show about a result, in one query: the type, its character and its
 * type info. Never the owner columns, the scores or the dates. undefined if no such id.
 */
export async function findSharedResultById(db: Db, resultId: string) {
  const [row] = await db
    .select({
      mbtiType: testResult.mbtiType,
      character: {
        name: character.name,
        imageUrl: character.imageUrl,
        description: character.description,
      },
      house: mbtiTypeInfo.house,
      goldenPair: mbtiTypeInfo.goldenPairType,
    })
    .from(testResult)
    // The result's own matched character, same join as GET /results/:resultId: a visitor
    // always sees the character the owner sees, even if matching ever stops following the type.
    .innerJoin(character, eq(character.id, testResult.matchedCharacterId))
    .innerJoin(mbtiTypeInfo, eq(mbtiTypeInfo.typeCode, testResult.mbtiType))
    .where(eq(testResult.id, resultId));
  return row;
}
