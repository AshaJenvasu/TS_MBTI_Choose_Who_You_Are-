import { afterEach, describe, expect, it, vi } from "vitest";
import { submitAnswers } from "./submit-test";
import { fakeTimeoutSignal, hangingFetch } from "./testing/hanging-request";

const RESULT_ID = "7b1f3c0e-5d0a-4c53-9a39-0a3c2b8d1e11";
const TOKEN = "0c2a2b74-6bd6-4c0e-a4a2-6f2e4d3b9d10";
const answers = [
  { questionId: 3, value: 5 },
  { questionId: 1, value: 2 },
];

function stub(response: () => Promise<Response>) {
  const fake = vi.fn(response);
  vi.stubGlobal("fetch", fake);
  return fake;
}
const json = (body: unknown, status = 201) =>
  Promise.resolve(
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }),
  );

afterEach(() => vi.unstubAllGlobals());

describe("submitAnswers", () => {
  it("POSTs the answers as JSON to /api/test/submit, by question id, with no token", async () => {
    const fake = stub(() => json({ resultId: RESULT_ID, guestToken: TOKEN }));
    await submitAnswers(answers);
    const [url, init] = fake.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/test/submit");
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("content-type")).toBe("application/json");
    expect(JSON.parse(init.body as string)).toEqual({ answers });
    expect(new Headers(init.headers).get("x-guest-token")).toBeNull();
  });

  it("returns the result id and the guest token, and ignores the rest of the body", async () => {
    stub(() => json({ resultId: RESULT_ID, guestToken: TOKEN, mbtiType: "INTJ", extra: 1 }));
    expect(await submitAnswers(answers)).toEqual({ resultId: RESULT_ID, guestToken: TOKEN });
  });

  it.each([
    ["null", { resultId: RESULT_ID, guestToken: null }],
    ["missing", { resultId: RESULT_ID }],
  ])("accepts a guestToken that is %s (a signed-in user has none)", async (_name, body) => {
    stub(() => json(body));
    const result = await submitAnswers(answers);
    expect(result.resultId).toBe(RESULT_ID);
    expect(result.guestToken ?? null).toBeNull();
  });

  it("fails with kind 'network' when there is no answer", async () => {
    stub(() => Promise.reject(new TypeError("fetch failed")));
    await expect(submitAnswers(answers)).rejects.toMatchObject({ kind: "network" });
  });

  it("fails with kind 'http' and the status on a non-2xx answer", async () => {
    stub(() => json({ error: { code: "INVALID_ANSWERS" } }, 400));
    await expect(submitAnswers(answers)).rejects.toMatchObject({ kind: "http", status: 400 });
  });

  it.each([
    ["a result id that is not a uuid", { resultId: "x", guestToken: TOKEN }],
    ["no result id", { guestToken: TOKEN }],
  ])("fails with kind 'shape' on %s", async (_name, body) => {
    stub(() => json(body));
    await expect(submitAnswers(answers)).rejects.toMatchObject({ kind: "shape" });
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
    void submitAnswers(answers).catch(failed);
    await vi.advanceTimersByTimeAsync(14_999);
    expect(failed).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(failed).toHaveBeenCalledTimes(1);
    expect(failed.mock.calls[0]?.[0]).toMatchObject({ name: "SubmitFetchError", kind: "network" });
  });
});
