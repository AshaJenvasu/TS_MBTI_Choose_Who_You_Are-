import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { PAIR_REASONS } from "./pair-reason-seed-data";
import { CHARACTERS, COMPATIBILITY, MBTI_TYPES } from "./seed-data";
import { character, mbtiTypeCompatibility, mbtiTypeInfo, mbtiTypePairReason } from "./schema";

/**
 * Makes the reference rows (16 types, 16 characters, 80 compatibility rows, and the pair-reason
 * text) equal to seed-data.ts and pair-reason-seed-data.ts: missing rows are inserted, existing
 * ones are overwritten, so those files are the source of truth (a hand edit in the database does
 * not survive). One transaction.
 * Never deletes: a row the seed no longer has stays (see reference-data-drift.ts).
 * A character is matched by mbti_type, so its id (test_result.matched_character_id) is kept.
 * Takes the db or a transaction; the caller owns the connection.
 * Needs a driver with interactive transactions (node-postgres today, not Neon HTTP).
 * Used by `bun run db:seed` (seed.ts) and by the test global setup.
 */
export async function seedReferenceData(db: Pick<NodePgDatabase, "transaction">): Promise<void> {
  await db.transaction(async (tx) => {
    // Order matters: types first, since everything else references them.
    await tx
      .insert(mbtiTypeInfo)
      .values([...MBTI_TYPES])
      .onConflictDoUpdate({
        target: mbtiTypeInfo.typeCode,
        set: {
          goldenPairType: sql`excluded.golden_pair_type`,
          house: sql`excluded.house`,
        },
      });
    await tx
      .insert(character)
      .values(CHARACTERS)
      .onConflictDoUpdate({
        target: character.mbtiType,
        set: {
          name: sql`excluded.name`,
          imageUrl: sql`excluded.image_url`,
          description: sql`excluded.description`,
        },
      });
    await tx
      .insert(mbtiTypeCompatibility)
      .values(COMPATIBILITY)
      .onConflictDoUpdate({
        target: [mbtiTypeCompatibility.typeCode, mbtiTypeCompatibility.otherType],
        set: { kind: sql`excluded.kind` },
      });
    await tx
      .insert(mbtiTypePairReason)
      .values(PAIR_REASONS)
      .onConflictDoUpdate({
        target: [mbtiTypePairReason.typeCode, mbtiTypePairReason.kind],
        set: {
          summary: sql`excluded.summary`,
          love: sql`excluded.love`,
          friend: sql`excluded.friend`,
          work: sql`excluded.work`,
        },
      });
  });
}
