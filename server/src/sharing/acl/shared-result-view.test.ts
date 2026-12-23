import { describe, expect, it } from "vitest";
import { toSharedResultView } from "./shared-result-view";

// S2 AC3: the ACL picks the allowed fields one by one (allowlist). Anything else on the
// Assessment data, today or added later (a new test_result column, an owner field), must
// never reach the SharedResultView.
const ALLOWED = {
  mbtiType: "ENFP",
  character: {
    name: "ENFP",
    imageUrl: "/placeholder/enfp.png",
    tagline: "a tagline",
    body: "a body",
  },
  house: "Moonmoth" as const,
  goldenPair: "INFJ",
};

const SENTINEL = "zz-s2-sentinel-91c4";

describe("shared view mapping — AC3 picks fields one by one", () => {
  it("returns exactly the allowlisted fields, in the allowlisted shape", () => {
    const view = toSharedResultView({ ...ALLOWED, character: { ...ALLOWED.character } });

    expect(view).toEqual(ALLOWED);
    expect(Object.keys(view).sort()).toEqual(["character", "goldenPair", "house", "mbtiType"]);
    expect(Object.keys(view.character).sort()).toEqual(["body", "imageUrl", "name", "tagline"]);
  });

  it("an extra field on the Assessment data (top level or inside character) never reaches the view", () => {
    // Passed as a variable (not a literal) on purpose: this is what a wider row looks like
    // at runtime, e.g. after someone adds a column to the query behind the public API.
    const source = {
      ...ALLOWED,
      character: { ...ALLOWED.character, id: 42, secret: SENTINEL },
      resultId: SENTINEL,
      userId: SENTINEL,
      guestToken: SENTINEL,
      eiScore: 11,
      createdAt: SENTINEL,
      futureColumn: SENTINEL,
    };

    const view = toSharedResultView(source);

    expect(view).toEqual(ALLOWED);
    expect(JSON.stringify(view)).not.toContain(SENTINEL);
  });

  it("returns a new object: the view does not share references with the source", () => {
    const source = { ...ALLOWED, character: { ...ALLOWED.character } };

    const view = toSharedResultView(source);

    expect(view).toEqual(ALLOWED);
    expect(view).not.toBe(source);
    expect(view.character).not.toBe(source.character);
  });
});
