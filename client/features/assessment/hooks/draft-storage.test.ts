import { describe, expect, it, vi } from "vitest";
import { DRAFT_STORAGE_KEY } from "@/features/assessment/schemas/draft-answers.schema";
import { clearDraft, readDraft, writeDraft } from "./draft-storage";

const ids = [1, 2, 3, 4, 5, 6];

function storageWith(raw: string | null) {
  return { getItem: vi.fn((key: string) => (key === DRAFT_STORAGE_KEY ? raw : null)) };
}

// CONTENT-3: the key and version of the 24-question quiz (one-sided sentences, 1 = disagree).
// Its values mean something else on the 36 two-sided questions, so it must never be read again.
const OLD_24_QUESTION_KEY = "mbti:quiz-draft:v1";

describe("writeDraft + readDraft", () => {
  it("gives back what was written", () => {
    const written: Record<string, string> = {};
    const storage = {
      setItem: (key: string, value: string) => {
        written[key] = value;
      },
      getItem: (key: string) => written[key] ?? null,
    };
    writeDraft(storage, { 1: 5, 3: 2 });
    expect(Object.keys(written)).toEqual([DRAFT_STORAGE_KEY]);
    expect(readDraft(storage, ids)).toEqual({ 1: 5, 3: 2 });
  });

  it("stores the answers by question id under a version", () => {
    const setItem = vi.fn();
    writeDraft({ setItem }, { 2: 4 });
    expect(JSON.parse(setItem.mock.calls[0]![1] as string)).toEqual({
      version: 2,
      answers: { "2": 4 },
    });
  });
});

describe("readDraft never applies the draft of the 24-question quiz (CONTENT-3)", () => {
  it("does not read the old key, even when it holds a well-formed draft", () => {
    const old = JSON.stringify({ version: 1, answers: { "1": 5, "2": 1 } });
    const storage = { getItem: vi.fn((key: string) => (key === OLD_24_QUESTION_KEY ? old : null)) };
    expect(readDraft(storage, ids)).toEqual({});
  });

  it("does not take an old version-1 draft copied under the current key", () => {
    const old = JSON.stringify({ version: 1, answers: { "1": 5, "2": 1 } });
    expect(readDraft(storageWith(old), ids)).toEqual({});
  });

  it("writes under a key that is not the old one", () => {
    const setItem = vi.fn();
    writeDraft({ setItem }, { 1: 3 });
    expect(setItem.mock.calls[0]![0]).not.toBe(OLD_24_QUESTION_KEY);
  });
});

describe("readDraft keeps a draft that cannot be used from breaking the page", () => {
  it("returns nothing when there is no storage", () => {
    expect(readDraft(null, ids)).toEqual({});
  });

  it("returns nothing when nothing was saved", () => {
    expect(readDraft(storageWith(null), ids)).toEqual({});
  });

  it("returns nothing for text that is not JSON", () => {
    expect(readDraft(storageWith("{oops"), ids)).toEqual({});
  });

  it("returns nothing for JSON of the wrong shape", () => {
    expect(readDraft(storageWith(JSON.stringify([1, 2, 3])), ids)).toEqual({});
    expect(readDraft(storageWith(JSON.stringify({ version: 2 })), ids)).toEqual({});
    expect(readDraft(storageWith(JSON.stringify({ version: 2, answers: "x" })), ids)).toEqual({});
  });

  it("returns nothing for another version", () => {
    expect(readDraft(storageWith(JSON.stringify({ version: 3, answers: { "1": 3 } })), ids)).toEqual(
      {},
    );
  });

  it("drops an answer outside 1-5 or not a whole number, and keeps the rest", () => {
    const raw = JSON.stringify({
      version: 2,
      answers: { "1": 0, "2": 6, "3": 2.5, "4": "3", "5": null, "6": 5 },
    });
    expect(readDraft(storageWith(raw), ids)).toEqual({ 6: 5 });
  });

  it("drops an id that is not a question now, and keeps the rest", () => {
    const raw = JSON.stringify({ version: 2, answers: { "1": 3, "999": 4, "abc": 2 } });
    expect(readDraft(storageWith(raw), ids)).toEqual({ 1: 3 });
  });

  it("returns nothing when reading the storage throws", () => {
    const storage = {
      getItem: () => {
        throw new DOMException("blocked", "SecurityError");
      },
    };
    expect(readDraft(storage, ids)).toEqual({});
  });
});

describe("writeDraft when the storage cannot be used", () => {
  it("does nothing without storage", () => {
    expect(() => writeDraft(null, { 1: 3 })).not.toThrow();
  });

  it("does not throw when writing fails (quota or blocked)", () => {
    const storage = {
      setItem: () => {
        throw new DOMException("full", "QuotaExceededError");
      },
    };
    expect(() => writeDraft(storage, { 1: 3 })).not.toThrow();
  });
});

describe("clearDraft (AC20: after a successful submit)", () => {
  it("removes the saved draft", () => {
    const removeItem = vi.fn();
    clearDraft({ removeItem });
    expect(removeItem).toHaveBeenCalledWith(DRAFT_STORAGE_KEY);
  });

  it("does nothing without storage, and survives a storage that throws", () => {
    expect(() => clearDraft(null)).not.toThrow();
    expect(() =>
      clearDraft({
        removeItem: () => {
          throw new Error("blocked");
        },
      }),
    ).not.toThrow();
  });
});
