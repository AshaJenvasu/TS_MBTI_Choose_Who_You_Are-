import { afterEach, describe, expect, it } from "vitest";
import { latestResult } from "./latest-result-storage";

const KEY = "mbti:latest-result:v1";
const A = crypto.randomUUID();
const B = crypto.randomUUID();

function memory() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
    map,
  };
}
const throwing = () => {
  throw new Error("blocked");
};
const blocked = { getItem: throwing, setItem: throwing, removeItem: throwing };

afterEach(latestResult.forgetSession);

describe("latest result: one value, the new one replaces the old", () => {
  it("saves the id under its own key", () => {
    const storage = memory();
    latestResult.write(storage, A);
    latestResult.write(storage, B);
    expect([...storage.map]).toEqual([[KEY, B]]);
    expect(latestResult.read(storage)).toBe(B);
  });

  it("has nothing before a write", () => {
    expect(latestResult.read(memory())).toBeNull();
  });

  it.each([
    ["is missing", null],
    ["throws", blocked],
  ])("keeps the value in memory without throwing when storage %s", (_name, storage) => {
    expect(() => latestResult.write(storage, A)).not.toThrow();
    expect(latestResult.read(storage)).toBe(A);
  });

  it("gives the new value, not the older saved one, when the new write fails", () => {
    const storage = memory();
    latestResult.write(storage, A);
    latestResult.write({ setItem: throwing }, B);
    expect(latestResult.read(storage)).toBe(B);
  });
});
