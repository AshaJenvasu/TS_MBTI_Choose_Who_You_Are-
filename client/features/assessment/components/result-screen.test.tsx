// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTimeoutSignal, hangingFetch } from "@/features/assessment/api/testing/hanging-request";
import { guestTokenKey } from "@/features/assessment/hooks/guest-token-storage";
import { ResultScreen } from "./result-screen";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const RESULT_ID = "7b1f3c0e-5d0a-4c53-9a39-0a3c2b8d1e11";
const TOKEN = "0c2a2b74-6bd6-4c0e-a4a2-6f2e4d3b9d10";

const result = {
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
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function stub(response: () => Promise<Response>) {
  const fake = vi.fn((_url: string, _init?: RequestInit) => response());
  vi.stubGlobal("fetch", fake);
  return fake;
}

function renderScreen() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={client}>
      <ResultScreen resultId={RESULT_ID} />
    </QueryClientProvider>,
  );
  return { ...view, client };
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(guestTokenKey(RESULT_ID), TOKEN);
  push.mockClear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("ResultScreen: loading", () => {
  it("shows a loading state while the result is on the way", () => {
    stub(() => new Promise<Response>(() => {}));
    renderScreen();
    expect(screen.getByRole("status").textContent).toMatch(/กำลังโหลดผล/);
  });
});

describe("ResultScreen AC9: the whole result", () => {
  beforeEach(() => {
    stub(() => Promise.resolve(json(result)));
  });

  it("shows the type, the house, the tagline and the body", async () => {
    renderScreen();
    expect((await screen.findByRole("heading", { level: 1 })).textContent).toBe("INTJ");
    expect(screen.getByText("บ้าน Foxwit")).toBeTruthy();
    expect(screen.getByText(result.character.tagline)).toBeTruthy();
    expect(screen.getByText(result.character.body)).toBeTruthy();
  });

  it("shows the percent of both letters of each of the 4 axes", async () => {
    renderScreen();
    await screen.findByRole("heading", { level: 1 });
    const axes = within(screen.getByRole("region", { name: "สัดส่วนของแต่ละแกน" }));
    for (const text of ["E 30%", "I 70%", "S 40%", "N 60%", "T 80%", "F 20%", "J 70%", "P 30%"]) {
      expect(axes.getByText(text)).toBeTruthy();
    }
  });

  it("shows the golden pair, the types that go well and the ones to watch", async () => {
    renderScreen();
    await screen.findByRole("heading", { level: 1 });
    expect(within(screen.getByRole("region", { name: "คู่ทอง" })).getByText("ENTP")).toBeTruthy();
    const good = within(screen.getByRole("region", { name: "เข้ากันดี" }));
    expect(good.getByText("ENFP")).toBeTruthy();
    expect(good.getByText("INFJ")).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "ต้องระวัง" })).getByText("ESFP")).toBeTruthy();
  });

  it("says the compatibility is by community popularity, and never calls it research or official", async () => {
    renderScreen();
    await screen.findByRole("heading", { level: 1 });
    const text = document.body.textContent ?? "";
    expect(text).toContain("ตามความนิยมในชุมชน MBTI");
    expect(text).not.toMatch(/งานวิจัย|ผลวิจัย|research|official/i);
  });

  it("shows a stand-in picture until the real one has loaded", async () => {
    const { container } = renderScreen();
    await screen.findByRole("heading", { level: 1 });
    expect(screen.getByRole("img", { name: /รูปสำรอง/ })).toBeTruthy();
    const photo = container.querySelector('img[src="/placeholder/intj.png"]') as HTMLImageElement;
    expect(photo).toBeTruthy();
    fireEvent.error(photo);
    expect(screen.getByRole("img", { name: /รูปสำรอง/ })).toBeTruthy();
    fireEvent.load(photo);
    expect(screen.queryByRole("img", { name: /รูปสำรอง/ })).toBeNull();
  });
});

describe("ResultScreen AC10: asking with the token, and a refresh", () => {
  it("asks for this result with the token in the header and not in the address", async () => {
    const fake = stub(() => Promise.resolve(json(result)));
    renderScreen();
    await screen.findByRole("heading", { level: 1 });
    const [url, init] = fake.mock.calls[0] as [string, RequestInit | undefined];
    expect(url).toBe(`/api/results/${RESULT_ID}`);
    expect(new Headers(init?.headers).get("x-guest-token")).toBe(TOKEN);
    expect(url).not.toContain(TOKEN);
  });

  it("shows the same result again after a reload (the page is built again, the token is still saved)", async () => {
    const fake = stub(() => Promise.resolve(json(result)));
    const first = renderScreen();
    await screen.findByRole("heading", { level: 1 });
    first.unmount();
    renderScreen();
    expect((await screen.findByRole("heading", { level: 1 })).textContent).toBe("INTJ");
    expect(fake).toHaveBeenCalledTimes(2);
  });
});

describe("ResultScreen AC11: a result that cannot be seen", () => {
  it.each([
    ["404 RESULT_NOT_FOUND", 404, "RESULT_NOT_FOUND"],
    ["400 AUTH_REQUIRED", 400, "AUTH_REQUIRED"],
  ])("says 'ไม่พบผลนี้' with a way to the quiz on %s", async (_name, status, code) => {
    stub(() => Promise.resolve(json({ error: { code } }, status)));
    renderScreen();
    expect((await screen.findByRole("alert")).textContent).toMatch(/ไม่พบผลนี้/);
    expect(screen.queryByRole("button", { name: "ลองใหม่" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "ไปทำแบบทดสอบ" }));
    expect(push).toHaveBeenCalledWith("/quiz");
  });

  it("says the same when this browser has no token for the result", async () => {
    localStorage.clear();
    const fake = stub(() => Promise.resolve(json({ error: { code: "AUTH_REQUIRED" } }, 400)));
    renderScreen();
    expect((await screen.findByRole("alert")).textContent).toMatch(/ไม่พบผลนี้/);
    const init = fake.mock.calls[0]?.[1];
    expect(new Headers(init?.headers).has("x-guest-token")).toBe(false);
  });

  it.each([
    ["a server error", () => Promise.resolve(json({ error: {} }, 500))],
    ["no network", () => Promise.reject(new TypeError("fetch failed"))],
  ])("offers 'ลองใหม่' on %s, and the retry shows the result", async (_name, failing) => {
    const outcomes = [failing, () => Promise.resolve(json(result))];
    stub(() => (outcomes.shift() as () => Promise<Response>)());
    renderScreen();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/โหลดผลไม่สำเร็จ/);
    expect(alert.textContent).not.toMatch(/ไม่พบผลนี้/);
    fireEvent.click(screen.getByRole("button", { name: "ลองใหม่" }));
    expect((await screen.findByRole("heading", { level: 1 })).textContent).toBe("INTJ");
  });
});

describe("ResultScreen: a reload in the background fails after the result came", () => {
  it("keeps the result on screen, with no error page", async () => {
    stub(() => Promise.resolve(json(result)));
    const { client } = renderScreen();
    await screen.findByRole("heading", { level: 1 });

    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("fetch failed"))));
    await act(async () => {
      await client.refetchQueries({ queryKey: ["result", RESULT_ID] });
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    // The test means nothing unless the reload failed while the old result was kept.
    const state = client.getQueryState(["result", RESULT_ID]);
    expect(state?.status).toBe("error");
    expect(state?.data).toBeTruthy();

    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("INTJ");
    expect(screen.getByText(result.character.body)).toBeTruthy();
  });
});

describe("F1-3 AC13: the reader's side of each axis stands out", () => {
  it("marks the letter of the type on each axis, for screen readers too", async () => {
    stub(() => Promise.resolve(json(result)));
    renderScreen();
    await screen.findByRole("heading", { level: 1 });
    const axes = within(screen.getByRole("region", { name: "สัดส่วนของแต่ละแกน" }));
    const marked = axes.getAllByText("ฝั่งของคุณ").map((mark) => mark.parentElement?.textContent);
    expect(marked).toHaveLength(4);
    for (const [index, text] of ["I 70%", "N 60%", "T 80%", "J 70%"].entries()) {
      expect(marked[index]).toContain(text);
    }
  });

  it("takes the side from the type on a 50/50 axis (the server's tie rule is not done again)", async () => {
    stub(() =>
      Promise.resolve(json({ ...result, mbtiType: "ENTJ", breakdown: { ...result.breakdown, ei: 50 } })),
    );
    renderScreen();
    await screen.findByRole("heading", { level: 1 });
    const axes = within(screen.getByRole("region", { name: "สัดส่วนของแต่ละแกน" }));
    expect(axes.getAllByText("ฝั่งของคุณ")[0]?.parentElement?.textContent).toContain("E 50%");
  });
});

describe("pair-reasons ticket 1: why each group of pairs is so", () => {
  const texts = (group: string) => ({
    summary: `${group}-ภาพรวม`,
    love: `${group}-รัก`,
    friend: `${group}-เพื่อน`,
    work: `${group}-งาน`,
  });
  const pairReasons = { golden: texts("ทอง"), compatible: texts("ดี"), challenging: texts("ระวัง") };
  const GROUPS = [
    ["คู่ทอง", "ENTP", pairReasons.golden],
    ["เข้ากันดี", "ENFPINFJ", pairReasons.compatible],
    ["ต้องระวัง", "ESFP", pairReasons.challenging],
  ] as const;

  async function showResult(body: unknown) {
    stub(() => Promise.resolve(json(body)));
    renderScreen();
    await screen.findByRole("heading", { level: 1 });
  }
  const group = (name: string) => screen.getByRole("region", { name });

  it.each(GROUPS)("%s: the overview is always in sight; love, friends and work are folded until opened", async (name, _types, text) => {
    await showResult({ ...result, pairReasons });
    expect(within(group(name)).getByText(text.summary).closest("details")).toBeNull();
    for (const [label, body] of [["ความรัก", text.love], ["เพื่อน", text.friend], ["งาน", text.work]] as const) {
      const fold = within(group(name)).getByText(body).closest("details");
      expect(fold?.open).toBe(false);
      fireEvent.click(within(group(name)).getByText(label, { selector: "summary" }));
      expect(fold?.open).toBe(true);
    }
  });

  it("reads in the order heading, types, overview, love, friends, work", async () => {
    await showResult({ ...result, pairReasons });
    for (const [name, types, text] of GROUPS) {
      expect(group(name).textContent).toBe(
        `${name}${types}${text.summary}ความรัก${text.love}เพื่อน${text.friend}งาน${text.work}`,
      );
    }
  });

  it("keeps the line about community popularity with the reasons on screen", async () => {
    await showResult({ ...result, pairReasons });
    expect(screen.getByText(pairReasons.golden.summary)).toBeTruthy();
    expect(screen.getByText("ความเข้ากันนี้ตามความนิยมในชุมชน MBTI")).toBeTruthy();
  });

  it("adds no reason text and no disclosure when pairReasons is null", async () => {
    await showResult({ ...result, pairReasons: null });
    for (const [name, types] of GROUPS) {
      expect(group(name).textContent).toBe(`${name}${types}`);
      // The heading and the list of types, nothing else: no empty box either.
      expect([...group(name).children].map((el) => el.tagName)).toEqual(["H2", "UL"]);
    }
    expect(document.querySelector("details")).toBeNull();
    expect(screen.getByText("ความเข้ากันนี้ตามความนิยมในชุมชน MBTI")).toBeTruthy();
  });
});

describe("ResultScreen AC11: a result that never comes", () => {
  afterEach(() => vi.useRealTimers());
  const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

  it("shows the same error at 15s, and retry gets the result", async () => {
    vi.useFakeTimers();
    fakeTimeoutSignal();
    vi.stubGlobal("fetch", hangingFetch());
    renderScreen();
    await advance(14_999);
    expect(screen.getByRole("status").textContent).toMatch(/กำลังโหลดผล/);
    await advance(1);
    await advance(10);
    expect(screen.getByRole("alert").textContent).toMatch(/โหลดผลไม่สำเร็จ/);

    stub(() => Promise.resolve(json(result)));
    fireEvent.click(screen.getByRole("button", { name: "ลองใหม่" }));
    await advance(10);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("INTJ");
  });
});
