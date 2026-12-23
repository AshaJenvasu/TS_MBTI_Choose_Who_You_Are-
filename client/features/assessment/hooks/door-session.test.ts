import { describe, expect, it } from "vitest";
import { takeDoorPlay } from "./door-session";

function memory() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  };
}

const blocked = () => {
  throw new Error("blocked");
};

describe("the door plays once per browser session (DESIGN.md, Intro)", () => {
  it("gives the show the first time, then not again in the same session", () => {
    const storage = memory();
    expect(takeDoorPlay(storage)).toBe(true);
    expect(takeDoorPlay(storage)).toBe(false);
  });

  it("gives the show again in a new session", () => {
    takeDoorPlay(memory());
    expect(takeDoorPlay(memory())).toBe(true);
  });

  it.each([
    ["is missing", null],
    ["throws on read", { getItem: blocked, setItem: () => {} }],
    ["throws on write", { getItem: () => null, setItem: blocked }],
  ])("still gives the show when storage %s", (_name, storage) => {
    expect(takeDoorPlay(storage)).toBe(true);
  });
});
