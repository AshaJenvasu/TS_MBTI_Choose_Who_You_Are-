import { z } from "zod";

/**
 * Version of the cached compatibility value. Bump it (v1 → v2) whenever the seed of
 * mbti_type_compatibility changes: new keys make every old cached value unreachable.
 * This is the main invalidation mechanism.
 */
const COMPAT_CACHE_KEY_VERSION = "v2";

/**
 * 24 h. Only a safety net for a forgotten version bump (old values expire within a day),
 * not the invalidation mechanism: compatibility is fixed reference data (16 types).
 */
export const COMPAT_CACHE_TTL_SECONDS = 86_400;

/**
 * Cache key of one type's compatibility lists. `typeCode` must come from the database
 * (the result row), never from the request: no ids, tokens or client input in the key.
 */
export const compatCacheKey = (typeCode: string) =>
  `type-compat:${COMPAT_CACHE_KEY_VERSION}:${typeCode}`;

/** What findCompatibilityByType returns, checked before a cached value is used. */
export const CompatibilityRowsSchema = z.array(
  z.object({
    otherType: z.string().regex(/^[EI][SN][TF][JP]$/),
    kind: z.enum(["compatible", "challenging"]),
  }),
);
