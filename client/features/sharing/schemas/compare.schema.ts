import { z } from "zod";

const TypeCode = z.string().length(4);

// The answer of GET /api/share/{shareToken}/compare (server: sharing/schema/compare-share.schema.ts).
export const CompareResponse = z.object({
  label: z.enum(["SAME_TYPE", "GOLDEN_PAIR", "COMPATIBLE", "CHALLENGING", "NEUTRAL"]),
  myType: TypeCode,
  theirType: TypeCode,
});
export type CompareResponse = z.infer<typeof CompareResponse>;

const PairReason = z.object({
  summary: z.string(),
  love: z.string(),
  friend: z.string(),
  work: z.string(),
});
export type PairReason = z.infer<typeof PairReason>;

/**
 * The part of GET /api/results/{resultId} this page needs (sharing may not import assessment).
 * Fields that are not named here are dropped. `pairReasons` of a wrong shape counts as none.
 */
export const MyResultResponse = z.object({
  mbtiType: TypeCode,
  character: z.object({ name: z.string(), imageUrl: z.string() }),
  house: z.enum(["Foxwit", "Moonmoth", "Wolfward", "Swiftwing"]),
  pairReasons: z
    .object({ golden: PairReason, compatible: PairReason, challenging: PairReason })
    .nullable()
    .catch(null),
});
export type MyResultResponse = z.infer<typeof MyResultResponse>;
