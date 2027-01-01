import { afterEach, describe, expect, it } from "vitest";
import { pendingShare } from "./pending-share-storage";

const KEY = "mbti:pending-share:v1";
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

afterEach(pendingShare.forgetSession);

describe("pending share: one link, forgotten only by its own name", () => {
  it("saves the link under its own key, the new one over the old", () => {
    const storage = memory();
    pendingShare.write(storage, A);
    pendingShare.write(storage, B);
    expect([...storage.map]).toEqual([[KEY, B]]);
  });

  it("forgets the link when the value matches", () => {
    const storage = memory();
    pendingShare.write(storage, A);
    pendingShare.forget(storage, A);
    expect(pendingShare.read(storage)).toBeNull();
    expect(storage.map.size).toBe(0);
  });

  it("keeps the link when another one is to be forgotten", () => {
    const storage = memory();
    pendingShare.write(storage, A);
    pendingShare.forget(storage, B);
    expect(pendingShare.read(storage)).toBe(A);
  });

  it.each([
    ["is missing", null],
    ["throws", blocked],
  ])("keeps and forgets the link in memory without throwing when storage %s", (_name, storage) => {
    expect(() => pendingShare.write(storage, A)).not.toThrow();
    pendingShare.forget(storage, B);
    expect(pendingShare.read(storage)).toBe(A);
    expect(() => pendingShare.forget(storage, A)).not.toThrow();
    expect(pendingShare.read(storage)).toBeNull();
  });

  it("keeps the saved link when the one to forget is newer and was never saved", () => {
    const storage = memory();
    pendingShare.write(storage, A);
    pendingShare.write({ setItem: throwing }, B);
    pendingShare.forget(storage, B);
    expect([...storage.map]).toEqual([[KEY, A]]);
    expect(pendingShare.read(storage)).toBe(A);
  });

  it.each(["x", "../x?a=1#b", "", `${A}/x`])("does not remember %j, and keeps the good link", (value) => {
    const storage = memory();
    pendingShare.write(storage, A);
    pendingShare.write(storage, value);
    expect([...storage.map]).toEqual([[KEY, A]]);
  });
});
