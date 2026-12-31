import { z } from "zod";

const TypeCode = z.string().length(4);

/**
 * The answer of GET /api/share/{shareToken} (server: sharing/schema/view-share.schema.ts). Fields
 * that are not named here are dropped, so nothing else of the owner can reach the screen.
 */
export const SharedResultViewResponse = z.object({
  mbtiType: TypeCode,
  character: z.object({
    name: z.string(),
    imageUrl: z.string(),
    tagline: z.string(),
    body: z.string(),
  }),
  house: z.enum(["Foxwit", "Moonmoth", "Wolfward", "Swiftwing"]),
  goldenPair: TypeCode,
});

export type SharedResultViewResponse = z.infer<typeof SharedResultViewResponse>;
