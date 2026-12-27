import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchResult } from "./result";
import { fakeTimeoutSignal, hangingFetch } from "./testing/hanging-request";

const RESULT_ID = "7b1f3c0e-5d0a-4c53-9a39-0a3c2b8d1e11";
const TOKEN = "0c2a2b74-6bd6-4c0e-a4a2-6f2e4d3b9d10";

export const fullResult = {
  mbtiType: "INTJ",
  character: {
    name: "INTJ",
    imageUrl: "/placeholder/intj.png",
    tagline: "คนที่วางแผนไว้ล่วงหน้าสามก้าวเสมอ",
    body: "เงียบๆ แต่หัวไม่เคยหยุดคิด",
  },
  house: "Foxwit",
  goldenPair: "ENTP",
  compatibleTypes: ["ENFP", "INFJ"],
  challengingTypes: ["ESFP"],
  breakdown: { ei: 30, sn: 40, tf: 80, jp: 70 },
  pairReasons: {
    golden: { summary: "ทอง-ภาพรวม", love: "ทอง-รัก", friend: "ทอง-เพื่อน", work: "ทอง-งาน" },
    compatible: { summary: "ดี-ภาพรวม", love: "ดี-รัก", friend: "ดี-เพื่อน", work: "ดี-งาน" },
    challenging: { summary: "ระวัง-ภาพรวม", love: "ระวัง-รัก", friend: "ระวัง-เพื่อน", work: "ระวัง-งาน" },
  },
};

function stub(response: () => Promise<Response>) {
  const fake = vi.fn((_url: string, _init?: RequestInit) => response());
  vi.stubGlobal("fetch", fake);
  return fake;
}
const json = (body: unknown, status = 200) =>
  Promise.resolve(
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }),
  );

afterEach(() => vi.unstubAllGlobals());

describe("fetchResult", () => {
  it("GETs /api/results/<id> with the token in X-Guest-Token, never in the URL", async () => {
    const fake = stub(() => json(fullResult));
    await fetchResult(RESULT_ID, TOKEN);
    const [url, init] = fake.mock.calls[0] ?? [];
    expect(url).toBe(`/api/results/${RESULT_ID}`);
    expect(url).not.toContain(TOKEN);
    expect(new Headers(init?.headers).get("x-guest-token")).toBe(TOKEN);
  });

  it("sends no X-Guest-Token when there is no token", async () => {
    const fake = stub(() => json(fullResult));
    await fetchResult(RESULT_ID, null);
    const init = fake.mock.calls[0]?.[1];
    expect(new Headers(init?.headers).has("x-guest-token")).toBe(false);
  });

  it("returns the whole result", async () => {
    stub(() => json(fullResult));
    expect(await fetchResult(RESULT_ID, TOKEN)).toEqual(fullResult);
  });

  const { pairReasons, ...withoutReasons } = fullResult;
  it.each([
    ["is null (a type with no text yet)", { ...withoutReasons, pairReasons: null }],
    ["is missing (a server from before this field)", withoutReasons],
    ["has two of the three groups", { ...withoutReasons, pairReasons: { ...pairReasons, golden: undefined } }],
    ["has a group without all four texts", { ...withoutReasons, pairReasons: { ...pairReasons, golden: { summary: "x" } } }],
    ["is not an object", { ...withoutReasons, pairReasons: "x" }],
  ])("still returns the result, with pairReasons null, when pairReasons %s", async (_name, body) => {
    stub(() => json(body));
    expect(await fetchResult(RESULT_ID, TOKEN)).toEqual({ ...withoutReasons, pairReasons: null });
  });

  it.each([
    [404, "RESULT_NOT_FOUND"],
    [400, "AUTH_REQUIRED"],
    [400, "INVALID_RESULT_ID"],
  ])("is 'not-found' for %i %s (wrong or missing token, no such result)", async (status, code) => {
    stub(() => json({ error: { code } }, status));
    await expect(fetchResult(RESULT_ID, TOKEN)).rejects.toMatchObject({ kind: "not-found", status });
  });

  it.each([
    ["a server error", () => json({ error: {} }, 500)],
    ["no network", () => Promise.reject(new TypeError("fetch failed"))],
    ["a body of the wrong shape", () => json({ mbtiType: "INTJ" })],
  ])("is 'unavailable' on %s (the reader can try again)", async (_name, response) => {
    stub(response);
    await expect(fetchResult(RESULT_ID, TOKEN)).rejects.toMatchObject({ kind: "unavailable" });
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
    void fetchResult(RESULT_ID, TOKEN).catch(failed);
    await vi.advanceTimersByTimeAsync(14_999);
    expect(failed).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(failed).toHaveBeenCalledTimes(1);
    expect(failed.mock.calls[0]?.[0]).toMatchObject({ name: "ResultFetchError", kind: "unavailable" });
  });
});
