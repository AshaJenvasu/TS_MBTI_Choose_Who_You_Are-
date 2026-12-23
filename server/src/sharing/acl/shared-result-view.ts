import type { SharedResultData } from "../../assessment/public";

/** What a visitor of a share link sees: anonymous, no ids, no scores, no dates (S2). */
export type SharedResultView = {
  mbtiType: string;
  character: SharedResultData["character"];
  house: SharedResultData["house"];
  goldenPair: string;
};

/**
 * Anti-corruption layer from Assessment's data to the public view. Builds a NEW object and
 * picks every allowed field by name (an allowlist): no spread, no omit. Anything else on the
 * source, today or added later, never reaches the response (c.json does not strip fields).
 */
export function toSharedResultView(source: SharedResultData): SharedResultView {
  return {
    mbtiType: source.mbtiType,
    character: {
      name: source.character.name,
      imageUrl: source.character.imageUrl,
      tagline: source.character.tagline,
      body: source.character.body,
    },
    house: source.house,
    goldenPair: source.goldenPair,
  };
}
