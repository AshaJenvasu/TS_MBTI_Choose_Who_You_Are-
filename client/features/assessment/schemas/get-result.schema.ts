import { z } from "zod";

// Same shape as GET /api/results/{resultId} (server: assessment/schema/get-result.schema.ts).
const Percent = z.number().int().min(0).max(100);
const TypeCode = z.string().length(4);

const PairReason = z.object({
  summary: z.string(),
  love: z.string(),
  friend: z.string(),
  work: z.string(),
});
export type PairReason = z.infer<typeof PairReason>;

export const GetResultResponse = z.object({
  mbtiType: TypeCode,
  character: z.object({
    name: z.string(),
    imageUrl: z.string(),
    tagline: z.string(),
    body: z.string(),
  }),
  house: z.enum(["Foxwit", "Moonmoth", "Wolfward", "Swiftwing"]),
  goldenPair: TypeCode,
  compatibleTypes: z.array(TypeCode),
  challengingTypes: z.array(TypeCode),
  /** % of the first letter of each axis (E, S, T, J); the other letter is 100 minus it. */
  breakdown: z.object({ ei: Percent, sn: Percent, tf: Percent, jp: Percent }),
  /**
   * Why each group of pairs is so; null for a type with no text yet. A server from before this
   * field, or a value of the wrong shape, also counts as null: the rest of the result still shows.
   */
  pairReasons: z
    .object({ golden: PairReason, compatible: PairReason, challenging: PairReason })
    .nullable()
    .catch(null),
});
export type GetResultResponse = z.infer<typeof GetResultResponse>;
