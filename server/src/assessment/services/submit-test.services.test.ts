import { describe, expect, it } from "vitest";
import type { Db } from "../../db/client";
import { toBreakdown } from "./breakdown";
import { QUESTIONS } from "./question-bank";
import { mbtiTypeFromNet, scoreAxes } from "./scoring";
import { submitTest } from "./submit-test.services";

// Ordering guarantee of POST /test/submit: the response parts that can throw on malformed stored
// data (description split, house check) are built BEFORE test_result is written. submitTest has no
// transaction, so a throw after the insert would leave a saved row the client never hears about.
// A fake Db (no connection): it answers the one character query and records every insert.

const ANSWERS = QUESTIONS.map((q) => ({ questionId: q.id, value: 3 }));

type MatchedRow = {
  characterId: number;
  name: string;
  house: string;
  imageUrl: string;
  description: string;
  goldenPairType: string;
};

const GOOD_ROW: MatchedRow = {
  characterId: 1,
  name: "ESTJ",
  house: "Wolfward",
  imageUrl: "/placeholder/estj.png",
  description: "a tagline\n\na body",
  goldenPairType: "ISTP",
};

function fakeDb(row: MatchedRow | undefined) {
  const inserted: unknown[] = [];
  const chain = {
    from: () => chain,
    innerJoin: () => chain,
    where: () => Promise.resolve(row === undefined ? [] : [row]),
  };
  const db = {
    select: () => chain,
    insert: () => ({
      values: (values: unknown) => {
        inserted.push(values);
        return {
          returning: () => Promise.resolve([{ id: "11111111-1111-4111-8111-111111111111" }]),
        };
      },
    }),
  } as unknown as Db;
  return { db, inserted };
}

describe("submitTest — malformed reference data fails before anything is written", () => {
  it("positive control: good data writes exactly one row and returns the shaped result", async () => {
    const { db, inserted } = fakeDb(GOOD_ROW);

    const guestToken = "22222222-2222-4222-8222-222222222222";
    const net = scoreAxes(ANSWERS);

    const result = await submitTest(db, ANSWERS, { guestToken });

    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toMatchObject({
      userId: null,
      guestToken,
      mbtiType: mbtiTypeFromNet(net),
      matchedCharacterId: 1,
      eiScore: net.EI,
      snScore: net.SN,
      tfScore: net.TF,
      jpScore: net.JP,
    });
    expect(result.resultId).toBe("11111111-1111-4111-8111-111111111111");
    expect(result.guestToken).toBe(guestToken);
    expect(result.mbtiType).toBe(mbtiTypeFromNet(net));
    expect(result.breakdown).toEqual(toBreakdown(net));
    expect(result.character).toEqual({
      name: "ESTJ",
      imageUrl: "/placeholder/estj.png",
      tagline: "a tagline",
      body: "a body",
    });
    expect(result.house).toBe("Wolfward");
    expect(result.goldenPair).toBe("ISTP");
  });

  // The message is asserted so a broken fake chain (TypeError) cannot pass these for the wrong reason.
  it.each([
    [
      "a description without a blank line",
      { description: "one block, no separator" },
      /no blank line/,
    ],
    ["an empty tagline", { description: "\n\nbody only" }, /empty tagline or an empty body/],
    ["an empty body", { description: "tagline only\n\n" }, /empty tagline or an empty body/],
    ["a house outside the 4 houses", { house: "House ESTJ Placeholder" }, /unknown house/],
  ])("%s: submitTest throws and test_result gets no row", async (_name, bad, message) => {
    const { db, inserted } = fakeDb({ ...GOOD_ROW, ...bad });

    await expect(
      submitTest(db, ANSWERS, { guestToken: "22222222-2222-4222-8222-222222222222" }),
    ).rejects.toThrow(message);

    expect(inserted).toEqual([]);
  });

  it("the same for a signed-in owner (userId)", async () => {
    const { db, inserted } = fakeDb({ ...GOOD_ROW, description: "no separator" });

    await expect(submitTest(db, ANSWERS, { userId: "user-1" })).rejects.toThrow(/no blank line/);

    expect(inserted).toEqual([]);
  });

  it("no character for the type still throws before any insert (unchanged behavior)", async () => {
    const { db, inserted } = fakeDb(undefined);

    await expect(
      submitTest(db, ANSWERS, { guestToken: "22222222-2222-4222-8222-222222222222" }),
    ).rejects.toThrow(/No character seeded/);

    expect(inserted).toEqual([]);
  });
});
