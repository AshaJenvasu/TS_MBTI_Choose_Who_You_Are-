import { describe, expect, it } from "vitest";
import { HOUSES, parseHouse, splitDescription } from "./character-profile";

describe("splitDescription — the one place that splits '<tagline>\\n\\n<body>'", () => {
  it("splits at the blank line into tagline and body", () => {
    expect(splitDescription("คนที่วางแผน\n\nเงียบๆ แต่หัวไม่เคยหยุดคิด")).toEqual({
      tagline: "คนที่วางแผน",
      body: "เงียบๆ แต่หัวไม่เคยหยุดคิด",
    });
  });

  it("splits at the first blank line only: later ones stay inside the body", () => {
    expect(splitDescription("t\n\nb1\n\nb2")).toEqual({ tagline: "t", body: "b1\n\nb2" });
  });

  it("keeps a single newline inside a part", () => {
    expect(splitDescription("t\n\nb1\nb2")).toEqual({ tagline: "t", body: "b1\nb2" });
  });

  it("throws on a description without a blank line (malformed data, never a guess)", () => {
    expect(() => splitDescription("just one block of text")).toThrow();
    expect(() => splitDescription("")).toThrow();
    expect(() => splitDescription("a\nb")).toThrow();
  });

  it("throws when the tagline or the body is empty", () => {
    expect(() => splitDescription("\n\nbody only")).toThrow();
    expect(() => splitDescription("tagline only\n\n")).toThrow();
  });
});

describe("parseHouse — the one narrowing of the stored house text to the 4 houses", () => {
  it("lists exactly the 4 houses", () => {
    expect([...HOUSES].sort()).toEqual(["Foxwit", "Moonmoth", "Swiftwing", "Wolfward"]);
  });

  it.each(HOUSES)("accepts %s", (house) => {
    expect(parseHouse(house)).toBe(house);
  });

  it("throws on any other value (the column is plain text, nothing else guards it)", () => {
    for (const bad of ["", "foxwit", "House INFJ Placeholder", "Hufflepuff"]) {
      expect(() => parseHouse(bad), bad).toThrow();
    }
  });
});
