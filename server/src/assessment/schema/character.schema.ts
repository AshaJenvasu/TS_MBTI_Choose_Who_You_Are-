import { z } from "@hono/zod-openapi";
import { HOUSES } from "../services/character-profile";

// Shared response pieces, defined once like Breakdown (breakdown.schema.ts). Each is registered
// as an OpenAPI component, so every endpoint that sends it points at the same $ref.

/** One of the 4 houses. Top level of a response, next to mbtiType and goldenPair. */
export const House = z.enum(HOUSES).openapi("House");

/** The character of a full result: the description is split into tagline and body. */
export const Character = z
  .object({
    name: z.string(),
    imageUrl: z.string(),
    tagline: z.string(),
    body: z.string(),
  })
  .openapi("Character");

/**
 * The short character of the result list and the claim response: only name and imageUrl.
 * Picked from Character (one definition of those fields) and registered under its own name:
 * a plain .pick() is an inline copy in OpenAPI, without a $ref.
 */
export const CharacterLite = Character.pick({ name: true, imageUrl: true }).openapi(
  "CharacterLite",
);
