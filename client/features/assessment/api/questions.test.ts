import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchQuestions, QuestionsFetchError } from "./questions";
import { fakeTimeoutSignal, hangingFetch } from "./testing/hanging-request";

// fetch is faked: no backend, no network.
function stubFetch(impl: () => Promise<Response>) {
  const fake = vi.fn((_input: RequestInfo | URL) => impl());
  vi.stubGlobal("fetch", fake);
  return fake;
}

function jsonResponse(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    }),
  );
}

async function failureOf(promise: Promise<unknown>): Promise<QuestionsFetchError> {
  try {
    await promise;
  } catch (err) {
    expect(err).toBeInstanceOf(QuestionsFetchError);
    return err as QuestionsFetchError;
  }
  throw new Error("expected fetchQuestions to reject, but it resolved");
}

/** A well-formed list of `length` two-sided questions. */
const list = (length: number) =>
  Array.from({ length }, (_, i) => ({
    id: i + 1,
    scene: `scene ${i + 1}`,
    left: `left ${i + 1}`,
    right: `right ${i + 1}`,
  }));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fetchQuestions", () => {
  it("returns the 36 questions of a well-formed response", async () => {
    const fake = stubFetch(() => jsonResponse({ questions: list(36) }));

    await expect(fetchQuestions()).resolves.toEqual({ questions: list(36) });
    expect(fake).toHaveBeenCalledTimes(1);
    expect(String(fake.mock.calls[0]?.[0])).toBe("/api/questions");
  });

  it("accepts an empty list (the page shows its empty state)", async () => {
    stubFetch(() => jsonResponse({ questions: [] }));
    await expect(fetchQuestions()).resolves.toEqual({ questions: [] });
  });

  it.each([1, 24, 35, 37])(
    "rejects a list of %i questions: only 36 can be put in axis order",
    async (length) => {
      stubFetch(() => jsonResponse({ questions: list(length) }));
      expect((await failureOf(fetchQuestions())).kind).toBe("shape");
    },
  );

  it("rejects the old one-sentence shape { id, text }", async () => {
    stubFetch(() =>
      jsonResponse({ questions: list(36).map(({ id }) => ({ id, text: `q${id}` })) }),
    );
    expect((await failureOf(fetchQuestions())).kind).toBe("shape");
  });

  it.each(["scene", "left", "right"] as const)("rejects an item without %s", async (field) => {
    const questions = list(36);
    const { [field]: _dropped, ...rest } = questions[0]!;
    stubFetch(() => jsonResponse({ questions: [rest, ...questions.slice(1)] }));
    expect((await failureOf(fetchQuestions())).kind).toBe("shape");
  });

  it("rejects an item whose id is not an integer", async () => {
    const questions = list(36);
    stubFetch(() => jsonResponse({ questions: [{ ...questions[0], id: "1" }, ...questions.slice(1)] }));
    expect((await failureOf(fetchQuestions())).kind).toBe("shape");
  });

  it("rejects questions that is not an array", async () => {
    stubFetch(() => jsonResponse({ questions: "nope" }));
    expect((await failureOf(fetchQuestions())).kind).toBe("shape");
  });

  it("rejects a body without the questions key", async () => {
    stubFetch(() => jsonResponse({ items: [] }));
    expect((await failureOf(fetchQuestions())).kind).toBe("shape");
  });

  it("rejects a body that is not JSON", async () => {
    stubFetch(() => Promise.resolve(new Response("<html>oops</html>", { status: 200 })));
    expect((await failureOf(fetchQuestions())).kind).toBe("shape");
  });

  it("rejects a non-2xx response with its status, even if the body looks right", async () => {
    stubFetch(() => jsonResponse({ questions: list(36) }, 502));
    const err = await failureOf(fetchQuestions());
    expect(err.kind).toBe("http");
    expect(err.status).toBe(502);
  });

  it("rejects when the network fails", async () => {
    stubFetch(() => Promise.reject(new TypeError("fetch failed")));
    const err = await failureOf(fetchQuestions());
    expect(err.kind).toBe("network");
    expect(err.status).toBeUndefined();
  });
});

describe("a request the server never answers", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("ends at 15s as the same failure as no answer at all", async () => {
    vi.useFakeTimers();
    fakeTimeoutSignal();
    vi.stubGlobal("fetch", hangingFetch());
    const failed = vi.fn();
    void fetchQuestions().catch(failed);
    await vi.advanceTimersByTimeAsync(14_999);
    expect(failed).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(failed).toHaveBeenCalledTimes(1);
    expect(failed.mock.calls[0]?.[0]).toMatchObject({ name: "QuestionsFetchError", kind: "network" });
  });
});
