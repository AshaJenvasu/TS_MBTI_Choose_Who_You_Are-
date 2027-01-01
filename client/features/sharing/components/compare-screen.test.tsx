// @vitest-environment jsdom
import { focusManager, onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ComparePage from "@/app/share/[shareToken]/compare/page";
import { pendingShare } from "@/features/sharing/hooks/pending-share-storage";
import { Providers } from "@/shared/providers/providers";
import { guestTokenKey } from "@/shared/utils/guest-token-storage";
import { REQUEST_TIMEOUT_MS } from "@/shared/utils/request-timeout";
import { CompareScreen } from "./compare-screen";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

// Made up afresh on every run: nothing here is a real token or id.
const shareToken = crypto.randomUUID();
const guestToken = crypto.randomUUID();
const resultId = crypto.randomUUID();
const friendResultId = crypto.randomUUID();

const reason = (word: string) => ({
  summary: `${word} สรุป`,
  love: `${word} ความรัก`,
  friend: `${word} เพื่อน`,
  work: `${word} งาน`,
});
const mine = {
  mbtiType: "INTJ",
  character: { name: "INTJ", imageUrl: "/characters/intj.webp", tagline: "ของฉัน", body: "ตัวฉัน" },
  house: "Foxwit",
  goldenPair: "ENTP",
  compatibleTypes: ["ENFP"],
  challengingTypes: ["ESFP"],
  breakdown: { ei: 37, sn: 41, tf: 83, jp: 71 },
  pairReasons: { golden: reason("ทอง"), compatible: reason("ดี"), challenging: reason("ระวัง") },
};
const theirs = {
  mbtiType: "ENTP",
  character: { name: "ENTP", imageUrl: "/characters/entp.webp", tagline: "ของเพื่อน", body: "ตัวเพื่อน" },
  house: "Foxwit",
  goldenPair: "INTJ",
};
const compared = { label: "GOLDEN_PAIR", myType: "INTJ", theirType: "ENTP" };
const newShareToken = crypto.randomUUID();

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const ok = (body: unknown) => () => Promise.resolve(json(body));
const fail = (status: number, code?: string) => () =>
  Promise.resolve(json(code ? { error: { code, message: "x" } } : {}, status));
const offline = () => Promise.reject(new TypeError("Failed to fetch"));
const NOT_MINE = fail(404, "RESULT_NOT_FOUND");

type Answer = () => Promise<Response>;
type Api = { compare: Answer[]; mine: Answer[]; theirs: Answer[]; share: Answer[] };

/** Answers are used one per request of that address, the last one repeats. */
function stubApi(answers: Partial<Api> = {}) {
  const queues: Api = {
    compare: [ok(compared)],
    mine: [ok(mine)],
    theirs: [ok(theirs)],
    share: [ok({ shareToken: newShareToken })],
    ...answers,
  };
  const fake = vi.fn((url: string, _init?: RequestInit) => {
    const queue = url.includes("/compare?")
      ? queues.compare
      : url.startsWith("/api/results/")
        ? queues.mine
        : url === "/api/share"
          ? queues.share
          : queues.theirs;
    const next = queue.length > 1 ? queue.shift() : queue[0];
    return (next as Answer)();
  });
  vi.stubGlobal("fetch", fake);
  return fake;
}

type Fake = ReturnType<typeof stubApi>;
const calls = (fake: Fake, match: (url: string) => boolean) => fake.mock.calls.filter(([url]) => match(url));
const compareCalls = (fake: Fake) => calls(fake, (url) => url.includes("/compare?"));
const mineCalls = (fake: Fake) => calls(fake, (url) => url.startsWith("/api/results/"));
const theirCalls = (fake: Fake) => calls(fake, (url) => url === `/api/share/${shareToken}`);
const shareCalls = (fake: Fake) => calls(fake, (url) => url === "/api/share");

const renderScreen = (id: string | null = resultId, token: string = shareToken) =>
  render(
    <Providers>
      <CompareScreen shareToken={token} resultId={id} />
    </Providers>,
  );

const TITLE = "คำทำนายของคู่นี้";
const NO_RESULT = "ไม่พบผลของคุณในเครื่องนี้";
const NO_LINK = "ไม่พบลิงก์นี้";
const FAILED = "เทียบไม่สำเร็จ";
const SHARE_BACK = "แชร์ผลของคุณกลับไป";
const loaded = () => screen.findByRole("heading", { level: 1, name: TITLE });
const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 20))));
const press = (element: HTMLElement) => act(async () => void fireEvent.click(element));
const tab = (name: string) => screen.getByRole("tab", { name });

beforeEach(() => {
  push.mockClear();
  localStorage.clear();
  localStorage.setItem(guestTokenKey(resultId), guestToken);
  // jsdom has no modal dialog.
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
});
afterEach(() => {
  cleanup();
  pendingShare.forgetSession();
  focusManager.setFocused(undefined);
  onlineManager.setOnline(true);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the requests of the compare page", () => {
  it("sends the guest token in the header of compare and my result only, never in an address", async () => {
    const fake = stubApi();
    renderScreen();
    await loaded();
    expect(fake).toHaveBeenCalledTimes(3);
    const [compareUrl, compareInit] = compareCalls(fake)[0] ?? [];
    expect(compareUrl).toBe(`/api/share/${shareToken}/compare?myResultId=${resultId}`);
    expect(new Headers(compareInit?.headers).get("x-guest-token")).toBe(guestToken);
    const [mineUrl, mineInit] = mineCalls(fake)[0] ?? [];
    expect(mineUrl).toBe(`/api/results/${resultId}`);
    expect(new Headers(mineInit?.headers).get("x-guest-token")).toBe(guestToken);
    const [, theirInit] = theirCalls(fake)[0] ?? [];
    expect(theirInit?.headers).toBeUndefined();
    expect(theirInit?.credentials).toBe("omit");
    for (const [url] of fake.mock.calls) expect(url).not.toContain(guestToken);
    expect(document.body.innerHTML).not.toContain(guestToken);
  });

  it("keeps the guest token out of every query key of the cache", async () => {
    stubApi();
    const client = new QueryClient();
    render(
      <QueryClientProvider client={client}>
        <CompareScreen shareToken={shareToken} resultId={resultId} />
      </QueryClientProvider>,
    );
    await loaded();
    const keys = client.getQueryCache().getAll().map((query) => JSON.stringify(query.queryKey));
    expect(keys).toHaveLength(3);
    for (const key of keys) expect(key).not.toContain(guestToken);
  });

  it("encodes made-up values of the address bar", async () => {
    const id = "../x?a=1#b";
    localStorage.setItem(guestTokenKey(id), guestToken);
    const fake = stubApi();
    renderScreen(id, "t/../u?v=1");
    await settle();
    const urls = fake.mock.calls.map(([url]) => url);
    expect(urls.sort()).toEqual([
      "/api/results/..%2Fx%3Fa%3D1%23b",
      "/api/share/t%2F..%2Fu%3Fv%3D1",
      "/api/share/t%2F..%2Fu%3Fv%3D1/compare?myResultId=..%2Fx%3Fa%3D1%23b",
    ]);
  });

  it("shows nothing of the friend beyond type and picture, and no axis share", async () => {
    stubApi({
      theirs: [ok({ ...theirs, resultId: friendResultId, ownerName: "สมชาย" })],
      compare: [ok({ ...compared, theirResultId: friendResultId })],
    });
    const { container } = renderScreen();
    await loaded();
    for (const hidden of [friendResultId, "สมชาย", "ของเพื่อน", "ตัวเพื่อน"])
      expect(container.innerHTML).not.toContain(hidden);
    // The words only: class names of the picture stand-in have "%" in them.
    for (const share of ["37", "41", "83", "71", "%"]) expect(container.textContent).not.toContain(share);
  });
});

describe("a pair that loads", () => {
  it("shows heading, both cards, seal, summary, tabs, community line, buttons in that order", async () => {
    stubApi();
    const { container } = renderScreen();
    await loaded();
    const text = container.textContent ?? "";
    let from = 0;
    for (const words of [
      TITLE,
      "คุณ",
      "INTJ",
      "เพื่อน",
      "ENTP",
      "คู่ทอง",
      "ทอง สรุป",
      "ความรัก",
      "ความเข้ากันนี้ตามความนิยมในชุมชน MBTI",
      "ดูผลของฉัน",
      "อยากให้เพื่อนรู้ด้วย?",
      SHARE_BACK,
      "ใครมีลิงก์ก็เปิดดูได้ และยังลบลิงก์ไม่ได้",
    ]) {
      // Each is looked for after the one before it: "เพื่อน" is on the page more than once.
      const at = text.indexOf(words, from);
      expect(at, words).toBeGreaterThanOrEqual(0);
      from = at + words.length;
    }
    const sources = [...container.querySelectorAll("img")].map((img) => img.getAttribute("src"));
    expect(sources).toEqual([mine.character.imageUrl, theirs.character.imageUrl]);
    expect(container.querySelector("[data-house]")).toBeNull();
    expect(container.innerHTML).not.toContain("shadow-glow");
  });

  it("goes to my own result from 'ดูผลของฉัน'", async () => {
    stubApi();
    renderScreen();
    await loaded();
    await press(screen.getByRole("button", { name: "ดูผลของฉัน" }));
    expect(push).toHaveBeenCalledWith(`/result/${resultId}`);
  });

  it.each([
    ["GOLDEN_PAIR", "คู่ทอง", "ทอง"],
    ["COMPATIBLE", "เข้ากันดี", "ดี"],
    ["CHALLENGING", "ต้องระวัง", "ระวัง"],
  ])("%s shows '%s' with the reasons of that group", async (label, words, group) => {
    stubApi({ compare: [ok({ ...compared, label })] });
    renderScreen();
    await loaded();
    expect(screen.getByText(words)).toBeTruthy();
    expect(screen.getByText(`${group} สรุป`)).toBeTruthy();
    expect(screen.getByRole("tabpanel").textContent).toBe(`${group} ความรัก`);
  });

  it.each([
    ["SAME_TYPE", "ไพ่ใบเดียวกัน", "type ตรงกันเป๊ะ เข้าใจกันง่าย แต่อาจพลาดเรื่องเดียวกันด้วย"],
    ["NEUTRAL", "ต้องลองรู้จักกัน", "ไม่ใช่คู่เด่นและไม่ใช่คู่ต้องระวัง ที่เหลือขึ้นอยู่กับสองคน"],
  ])("%s shows '%s' with its own line and no tabs", async (label, words, line) => {
    stubApi({ compare: [ok({ ...compared, label })] });
    renderScreen();
    await loaded();
    expect(screen.getByText(words)).toBeTruthy();
    expect(screen.getByText(line)).toBeTruthy();
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.getByText("ความเข้ากันนี้ตามความนิยมในชุมชน MBTI")).toBeTruthy();
  });

  it("hides summary and tabs when there are no pair reasons", async () => {
    stubApi({ mine: [ok({ ...mine, pairReasons: null })] });
    renderScreen();
    await loaded();
    expect(screen.getByText("คู่ทอง")).toBeTruthy();
    expect(screen.queryByText(/สรุป/)).toBeNull();
    expect(screen.queryByRole("tablist")).toBeNull();
  });

  it("opens the tabs at 'ความรัก' and moves with the arrows, Home and End", async () => {
    stubApi();
    renderScreen();
    await loaded();
    const chosen = () => screen.getByRole("tab", { selected: true });
    const panel = () => screen.getByRole("tabpanel").textContent;
    expect(chosen().textContent).toBe("ความรัก");
    for (const name of ["ความรัก", "เพื่อน", "งาน"]) expect(tab(name).className).toContain("min-h-11");
    expect([tab("ความรัก").tabIndex, tab("เพื่อน").tabIndex, tab("งาน").tabIndex]).toEqual([0, -1, -1]);
    const key = (name: string) => fireEvent.keyDown(document.activeElement as HTMLElement, { key: name });
    tab("ความรัก").focus();
    for (const [name, label, text] of [
      ["ArrowRight", "เพื่อน", "ทอง เพื่อน"],
      ["End", "งาน", "ทอง งาน"],
      ["ArrowRight", "ความรัก", "ทอง ความรัก"],
      ["ArrowLeft", "งาน", "ทอง งาน"],
      ["Home", "ความรัก", "ทอง ความรัก"],
    ] as const) {
      key(name);
      expect(chosen().textContent).toBe(label);
      expect(document.activeElement).toBe(chosen());
      expect(panel()).toBe(text);
    }
    fireEvent.click(tab("เพื่อน"));
    expect(panel()).toBe("ทอง เพื่อน");
    expect(screen.getByRole("tabpanel").getAttribute("aria-labelledby")).toBe(tab("เพื่อน").id);
    expect(tab("เพื่อน").getAttribute("aria-controls")).toBe(screen.getByRole("tabpanel").id);
  });
});

describe("sharing my result back", () => {
  it("asks for a link only on the press, then opens the invite card with my result", async () => {
    const fake = stubApi();
    renderScreen();
    await loaded();
    await settle();
    expect(shareCalls(fake)).toHaveLength(0);
    const button = screen.getByRole("button", { name: SHARE_BACK });
    await press(button);
    const [, init] = shareCalls(fake)[0] ?? [];
    expect(new Headers(init?.headers).get("x-guest-token")).toBe(guestToken);
    expect(JSON.parse(init?.body as string)).toEqual({ resultId });
    const card = within(await screen.findByRole("dialog"));
    expect(card.getByText("INTJ")).toBeTruthy();
    expect(card.getByText("บ้าน Foxwit")).toBeTruthy();
    expect((card.getByRole("textbox") as HTMLInputElement).value).toBe(`${location.origin}/share/${newShareToken}`);
    await press(card.getByRole("button", { name: "ปิด" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it("says the link could not be made, and tries again on 'ลองใหม่'", async () => {
    const fake = stubApi({ share: [fail(500), ok({ shareToken: newShareToken })] });
    renderScreen();
    await loaded();
    await press(screen.getByRole("button", { name: SHARE_BACK }));
    expect((await screen.findByRole("alert")).textContent).toContain("สร้างลิงก์ไม่สำเร็จ");
    await press(screen.getByRole("button", { name: "ลองใหม่" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(shareCalls(fake)).toHaveLength(2);
  });
});

describe("a link for my result that cannot be made", () => {
  it.each([
    [404, "RESULT_NOT_FOUND"],
    [400, "AUTH_REQUIRED"],
    [400, "INVALID_RESULT_ID"],
  ])("says my result is not found on %i %s, with no 'ลองใหม่'", async (status, code) => {
    const fake = stubApi({ share: [fail(status, code)] });
    renderScreen();
    await loaded();
    await press(screen.getByRole("button", { name: SHARE_BACK }));
    expect((await screen.findByRole("alert")).textContent).toBe(NO_RESULT);
    expect(screen.queryByRole("button", { name: "ลองใหม่" })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    await settle();
    expect(shareCalls(fake)).toHaveLength(1);
  });
});

describe("a pair that cannot be shown", () => {
  it("says it is comparing while it waits", async () => {
    stubApi({ compare: [() => new Promise<Response>(() => {})] });
    renderScreen();
    await settle();
    expect(screen.getByRole("status").textContent).toContain("กำลังเทียบไพ่…");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it.each<[string, () => string | null]>([
    ["no result in the address", () => null],
    [
      "no token on this device",
      () => {
        localStorage.clear();
        return resultId;
      },
    ],
  ])("sends no request at all with %s, even for a bad link", async (_name, arrange) => {
    const fake = stubApi({ theirs: [fail(404)], compare: [fail(404, "SHARE_NOT_FOUND")] });
    renderScreen(arrange());
    await screen.findByText(NO_RESULT);
    await settle();
    expect(fake).not.toHaveBeenCalled();
    await press(screen.getByRole("button", { name: "ทำแบบทดสอบ" }));
    expect(push).toHaveBeenCalledWith("/");
  });

  it.each<[string, Partial<Api>]>([
    ["compare RESULT_NOT_FOUND", { compare: [fail(404, "RESULT_NOT_FOUND")] }],
    ["compare INVALID_RESULT_ID", { compare: [fail(400, "INVALID_RESULT_ID")] }],
    ["compare AUTH_REQUIRED", { compare: [fail(400, "AUTH_REQUIRED")] }],
    ["result INVALID_RESULT_ID", { mine: [fail(400, "INVALID_RESULT_ID")] }],
    ["result AUTH_REQUIRED", { mine: [fail(400, "AUTH_REQUIRED")] }],
    ["result RESULT_NOT_FOUND", { mine: [NOT_MINE] }],
    ["result not found beside a server error", { mine: [NOT_MINE], compare: [fail(500)] }],
  ])("says my result is not found on %s", async (_name, answers) => {
    stubApi(answers);
    renderScreen();
    await screen.findByText(NO_RESULT);
    expect(screen.queryByRole("button", { name: "ลองใหม่" })).toBeNull();
    await press(screen.getByRole("button", { name: "ทำแบบทดสอบ" }));
    expect(push).toHaveBeenCalledWith("/");
  });

  it.each<[string, Partial<Api>]>([
    ["compare SHARE_NOT_FOUND", { compare: [fail(404, "SHARE_NOT_FOUND")] }],
    ["compare INVALID_SHARE_TOKEN", { compare: [fail(400, "INVALID_SHARE_TOKEN")] }],
    ["link 400", { theirs: [fail(400, "INVALID_SHARE_TOKEN")] }],
    ["link 404", { theirs: [fail(404, "SHARE_NOT_FOUND")] }],
    ["link not found beside a server error", { theirs: [fail(404, "SHARE_NOT_FOUND")], mine: [fail(500)] }],
  ])("says the link is not found on %s and offers my result", async (_name, answers) => {
    stubApi(answers);
    renderScreen();
    await screen.findByText(NO_LINK);
    expect(screen.queryByRole("button", { name: "ลองใหม่" })).toBeNull();
    await press(screen.getByRole("button", { name: "ดูผลของฉัน" }));
    expect(push).toHaveBeenCalledWith(`/result/${resultId}`);
  });

  it("says the link is not found when neither is found, and offers the test", async () => {
    stubApi({ theirs: [fail(404, "SHARE_NOT_FOUND")], mine: [NOT_MINE], compare: [fail(404, "SHARE_NOT_FOUND")] });
    renderScreen();
    await screen.findByText(NO_LINK);
    expect(screen.queryByText(NO_RESULT)).toBeNull();
    await press(screen.getByRole("button", { name: "ทำแบบทดสอบ" }));
    expect(push).toHaveBeenCalledWith("/");
  });

  it("waits for every request before it decides", async () => {
    let answer = () => {};
    stubApi({
      mine: [NOT_MINE],
      theirs: [() => new Promise<Response>((resolve) => (answer = () => resolve(json({ error: { code: "SHARE_NOT_FOUND" } }, 404))))],
    });
    renderScreen();
    await settle();
    expect(screen.queryByText(NO_RESULT)).toBeNull();
    await act(async () => answer());
    await screen.findByText(NO_LINK);
  });

  it.each<[string, Partial<Api>]>([
    ["compare 500", { compare: [fail(500)] }],
    ["compare 404 with no code", { compare: [fail(404)] }],
    ["an unknown label", { compare: [ok({ ...compared, label: "BEST" })] }],
    ["result 500", { mine: [fail(500)] }],
    ["result 400 with no code", { mine: [fail(400)] }],
    ["result 401 with no code", { mine: [fail(401)] }],
    ["result 403 with no code", { mine: [fail(403)] }],
    ["result 404 with no code", { mine: [fail(404)] }],
    ["result 404 with an unknown code", { mine: [fail(404, "NOT_FOUND")] }],
    ["404 with no code on every address", { compare: [fail(404)], mine: [fail(404)], theirs: [fail(404)] }],
    ["a result of the wrong shape", { mine: [ok({ mbtiType: "INTJ" })] }],
    ["link 500", { theirs: [fail(500)] }],
    ["link 404 with no code", { theirs: [fail(404)] }],
    ["no network", { compare: [offline] }],
    ["a body that is not JSON", { mine: [() => Promise.resolve(new Response("<html>", { status: 200 }))] }],
  ])("says it could not compare on %s, with a retry and no second try", async (_name, answers) => {
    const fake = stubApi(answers);
    renderScreen();
    await screen.findByText(FAILED);
    expect(screen.getByRole("button", { name: "ลองใหม่" })).toBeTruthy();
    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
      onlineManager.setOnline(false);
      onlineManager.setOnline(true);
    });
    await settle();
    expect(fake).toHaveBeenCalledTimes(3);
  });

  it("asks again only for what failed on 'ลองใหม่'", async () => {
    const fake = stubApi({ compare: [fail(500), ok(compared)] });
    renderScreen();
    await press(await screen.findByRole("button", { name: "ลองใหม่" }));
    await loaded();
    expect([compareCalls(fake).length, mineCalls(fake).length, theirCalls(fake).length]).toEqual([2, 1, 1]);
  });

  it("offers my result beside 'ลองใหม่' as a second button", async () => {
    stubApi({ compare: [fail(500)] });
    renderScreen();
    await screen.findByText(FAILED);
    const mineButton = screen.getByRole("button", { name: "ดูผลของฉัน" });
    expect(mineButton.className).toContain("border-base-content");
    expect(screen.getByRole("button", { name: "ลองใหม่" }).compareDocumentPosition(mineButton)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    await press(mineButton);
    expect(push).toHaveBeenCalledWith(`/result/${resultId}`);
  });

  it("gives every request the timeout", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    stubApi();
    renderScreen();
    await loaded();
    expect(timeout.mock.calls).toEqual([[REQUEST_TIMEOUT_MS], [REQUEST_TIMEOUT_MS], [REQUEST_TIMEOUT_MS]]);
  });
});

describe("the route of the compare page", () => {
  const open = async (result?: string | string[]) =>
    (await ComparePage({ params: Promise.resolve({ shareToken }), searchParams: Promise.resolve({ result }) })).props;

  it("hands the screen the token of the path and the result of the query", async () => {
    expect(await open(resultId)).toEqual({ shareToken, resultId });
  });

  it.each([undefined, "", ["a", "b"]])("reads %j as no result", async (result) => {
    expect(await open(result)).toEqual({ shareToken, resultId: null });
  });
});

const PENDING = "mbti:pending-share:v1";

describe("the remembered link on the compare page (F4-3c)", () => {
  it.each<[string, () => string]>([
    [
      "no token on this device",
      () => {
        localStorage.clear();
        return resultId;
      },
    ],
    ["my result is not found", () => resultId],
  ])("remembers the link on 'ทำแบบทดสอบ' with %s", async (_name, arrange) => {
    stubApi({ mine: [NOT_MINE] });
    renderScreen(arrange());
    await screen.findByText(NO_RESULT);
    expect(localStorage.getItem(PENDING)).toBeNull();
    await press(screen.getByRole("button", { name: "ทำแบบทดสอบ" }));
    expect(localStorage.getItem(PENDING)).toBe(shareToken);
    expect(push).toHaveBeenCalledWith("/");
  });

  it("forgets the link once the pair is shown", async () => {
    localStorage.setItem(PENDING, shareToken);
    stubApi();
    renderScreen();
    await loaded();
    await settle();
    expect(localStorage.getItem(PENDING)).toBeNull();
  });

  it.each<[string, Partial<Api>]>([
    ["compare SHARE_NOT_FOUND", { compare: [fail(404, "SHARE_NOT_FOUND")] }],
    ["link 404", { theirs: [fail(404, "SHARE_NOT_FOUND")] }],
    ["link and result both not found", { theirs: [fail(404, "SHARE_NOT_FOUND")], mine: [NOT_MINE] }],
  ])("forgets the link on %s", async (_name, answers) => {
    localStorage.setItem(PENDING, shareToken);
    stubApi(answers);
    renderScreen();
    await screen.findByText(NO_LINK);
    await settle();
    expect(localStorage.getItem(PENDING)).toBeNull();
  });

  it.each<[string, Partial<Api>]>([
    ["a pair that is shown", {}],
    ["a link that is not found", { theirs: [fail(404, "SHARE_NOT_FOUND")] }],
  ])("keeps another remembered link after %s", async (_name, answers) => {
    const other = crypto.randomUUID();
    localStorage.setItem(PENDING, other);
    stubApi(answers);
    renderScreen();
    await screen.findByText(answers.theirs ? NO_LINK : TITLE);
    await settle();
    expect(localStorage.getItem(PENDING)).toBe(other);
  });

  it.each<[string, Partial<Api>, string]>([
    ["a server error", { compare: [fail(500)] }, FAILED],
    ["no network", { compare: [offline] }, FAILED],
    ["a link 404 with no code", { theirs: [fail(404)] }, FAILED],
    ["my result not found", { mine: [NOT_MINE] }, NO_RESULT],
  ])("keeps the link on %s", async (_name, answers, words) => {
    localStorage.setItem(PENDING, shareToken);
    stubApi(answers);
    renderScreen();
    await screen.findByText(words);
    await settle();
    expect(localStorage.getItem(PENDING)).toBe(shareToken);
  });
});

describe("a made-up link is not remembered (F4-3c)", () => {
  it("keeps the good link when 'ทำแบบทดสอบ' is pressed under a link that is not a UUID", async () => {
    const good = crypto.randomUUID();
    localStorage.setItem(PENDING, good);
    localStorage.removeItem(guestTokenKey(resultId));
    stubApi();
    renderScreen(resultId, "not-a-link");
    await press(await screen.findByRole("button", { name: "ทำแบบทดสอบ" }));
    expect(localStorage.getItem(PENDING)).toBe(good);
    expect(push).toHaveBeenCalledWith("/");
  });
});

describe("a dead link stays forgotten (F4-3c)", () => {
  it("does not remember the link from the button of 'ไม่พบลิงก์นี้'", async () => {
    localStorage.setItem("mbti:pending-share:v1", shareToken);
    stubApi({ theirs: [fail(404, "SHARE_NOT_FOUND")], mine: [NOT_MINE] });
    renderScreen();
    await screen.findByText(NO_LINK);
    await press(screen.getByRole("button", { name: "ทำแบบทดสอบ" }));
    expect(push).toHaveBeenCalledWith("/");
    expect(localStorage.getItem("mbti:pending-share:v1")).toBeNull();
  });
});
