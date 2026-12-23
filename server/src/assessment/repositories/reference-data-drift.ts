// Compares the reference tables with seed-data.ts and pair-reason-seed-data.ts by key. Reads only: nothing is ever deleted
// here, because the seed cannot know whether an unknown row is still in use.
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { PAIR_REASONS } from "./pair-reason-seed-data";
import { CHARACTERS, COMPATIBILITY, MBTI_TYPES } from "./seed-data";
import { character, mbtiTypeCompatibility, mbtiTypeInfo, mbtiTypePairReason } from "./schema";

/** Keys only, never row values: this is printed by `bun run db:seed`. */
export type TableDrift = { table: string; extra: string[]; missing: string[] };

function compare(table: string, inDatabase: string[], inSeed: string[]): TableDrift {
  const database = new Set(inDatabase);
  const seed = new Set(inSeed);
  return {
    table,
    extra: inDatabase.filter((key) => !seed.has(key)).sort(),
    missing: inSeed.filter((key) => !database.has(key)).sort(),
  };
}

/** One entry per table whose keys differ from the seed; [] when they all match. */
export async function findReferenceDataDrift(
  db: Pick<NodePgDatabase, "select">,
): Promise<TableDrift[]> {
  const types = await db.select({ typeCode: mbtiTypeInfo.typeCode }).from(mbtiTypeInfo);
  const characters = await db.select({ mbtiType: character.mbtiType }).from(character);
  const pairs = await db
    .select({
      typeCode: mbtiTypeCompatibility.typeCode,
      otherType: mbtiTypeCompatibility.otherType,
    })
    .from(mbtiTypeCompatibility);
  const reasons = await db
    .select({ typeCode: mbtiTypePairReason.typeCode, kind: mbtiTypePairReason.kind })
    .from(mbtiTypePairReason);
  const pairKey = (p: { typeCode: string; otherType: string }) => `${p.typeCode}/${p.otherType}`;
  const reasonKey = (r: { typeCode: string; kind: string }) => `${r.typeCode}/${r.kind}`;

  return [
    compare(
      "mbti_type_info",
      types.map((t) => t.typeCode),
      MBTI_TYPES.map((t) => t.typeCode),
    ),
    compare(
      "character",
      characters.map((c) => c.mbtiType),
      CHARACTERS.map((c) => c.mbtiType),
    ),
    compare("mbti_type_compatibility", pairs.map(pairKey), COMPATIBILITY.map(pairKey)),
    compare("mbti_type_pair_reason", reasons.map(reasonKey), PAIR_REASONS.map(reasonKey)),
  ].filter((drift) => drift.extra.length > 0 || drift.missing.length > 0);
}

export function formatDriftReport(drift: TableDrift[]): string {
  const lines = drift.flatMap(({ table, extra, missing }) => [
    ...(extra.length > 0 ? [`  ${table}: extra ${extra.join(", ")}`] : []),
    ...(missing.length > 0 ? [`  ${table}: missing ${missing.join(", ")}`] : []),
  ]);
  return [
    "Reference data seeded successfully, but the database keys do not match the seed",
    "(nothing was deleted; review these rows by hand):",
    ...lines,
  ].join("\n");
}
