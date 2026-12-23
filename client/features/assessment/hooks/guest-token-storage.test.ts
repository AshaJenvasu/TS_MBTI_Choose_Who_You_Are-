import { afterEach, describe, expect, it } from "vitest";
import {
  forgetSessionTokens,
  guestTokenKey,
  readGuestToken,
  writeGuestToken,
} from "./guest-token-storage";

afterEach(forgetSessionTokens);

const A = "7b1f3c0e-5d0a-4c53-9a39-0a3c2b8d1e11";
const B = "9d9a7a2e-1f3b-4f0a-8a55-2f7c1c1d2e22";

function memory() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    map,
  };
}

describe("guest token storage (one token per result id)", () => {
  it("reads back what was written for the same result id", () => {
    const storage = memory();
    writeGuestToken(storage, A, "token-a");
    expect(readGuestToken(storage, A)).toBe("token-a");
  });

  it("keeps the tokens of two results apart", () => {
    const storage = memory();
    writeGuestToken(storage, A, "token-a");
    writeGuestToken(storage, B, "token-b");
    expect(readGuestToken(storage, A)).toBe("token-a");
    expect(readGuestToken(storage, B)).toBe("token-b");
    expect(guestTokenKey(A)).not.toBe(guestTokenKey(B));
  });

  it("has no token for a result that was never saved", () => {
    expect(readGuestToken(memory(), A)).toBeNull();
  });

  it("does not put the token in the key", () => {
    const storage = memory();
    writeGuestToken(storage, A, "secret-token");
    expect([...storage.map.keys()].join()).not.toContain("secret-token");
  });

  it("treats a missing storage as no token and a write as a no-op", () => {
    expect(readGuestToken(null, A)).toBeNull();
    expect(() => writeGuestToken(null, A, "t")).not.toThrow();
  });

  it("survives a storage that throws", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("full");
      },
    };
    expect(readGuestToken(broken, A)).toBeNull();
    expect(() => writeGuestToken(broken, A, "t")).not.toThrow();
  });

  it("ignores an empty stored value", () => {
    const storage = memory();
    storage.setItem(guestTokenKey(A), "");
    expect(readGuestToken(storage, A)).toBeNull();
  });
});

describe("guest token when the browser cannot keep it (storage missing, or setItem throws)", () => {
  const broken = {
    getItem: () => null,
    setItem: () => {
      throw new Error("full");
    },
  };

  it.each([
    ["is missing", null],
    ["throws on write", broken],
  ])("still gives the token back in this page session when storage %s", (_name, storage) => {
    writeGuestToken(storage, A, "token-a");
    expect(readGuestToken(storage, A)).toBe("token-a");
  });

  it("keeps the tokens of two results apart", () => {
    writeGuestToken(null, A, "token-a");
    writeGuestToken(null, B, "token-b");
    expect(readGuestToken(null, A)).toBe("token-a");
    expect(readGuestToken(null, B)).toBe("token-b");
  });

  it("prefers the saved token to the one in memory", () => {
    writeGuestToken(null, A, "in-memory");
    const storage = memory();
    storage.setItem(guestTokenKey(A), "saved");
    expect(readGuestToken(storage, A)).toBe("saved");
  });

  it("does not keep in memory a token that storage kept (a reload must behave the same for everyone)", () => {
    const storage = memory();
    writeGuestToken(storage, A, "token-a");
    expect(readGuestToken(null, A)).toBeNull();
  });
});
