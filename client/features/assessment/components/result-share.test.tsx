// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pendingShare } from "@/features/sharing/hooks/pending-share-storage";
import { forgetSessionTokens, guestTokenKey, writeGuestToken } from "@/shared/utils/guest-token-storage";
import { REVEAL_TIMING } from "@/features/assessment/hooks/reveal-phase";
import { REQUEST_TIMEOUT_MS } from "@/shared/utils/request-timeout";
import { issueRevealTicket, takeRevealTicket } from "@/features/assessment/hooks/reveal-ticket";
import { ResultScreen } from "./result-screen";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const RESULT_ID = "7b1f3c0e-5d0a-4c53-9a39-0a3c2b8d1e11";
const TOKEN = "0c2a2b74-6bd6-4c0e-a4a2-6f2e4d3b9d10"; // secret-ok: made-up guest token of a test
const SHARE_TOKEN = "9f6d2c51-1a3b-4e8f-b0c7-5d4e3f2a1b09"; // secret-ok: made-up share token of a test
const PICTURE = "/characters/intj.webp";
const WARNING = "ใครมีลิงก์ก็เปิดดูได้ และยังลบลิงก์ไม่ได้";

const result = {
  mbtiType: "INTJ",
  character: {
    name: "INTJ",
    imageUrl: PICTURE,
    tagline: "คนที่วางแผนไว้ล่วงหน้าสามก้าวเสมอ",
    body: "เงียบๆ แต่หัวไม่เคยหยุดคิด",
  },
  house: "Foxwit",
  goldenPair: "ENTP",
  compatibleTypes: ["ENFP"],
  challengingTypes: ["ESFP"],
  breakdown: { ei: 30, sn: 40, tf: 80, jp: 70 },
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const created = () => Promise.resolve(json({ shareToken: SHARE_TOKEN }, 201));

/** The result is always there; `answers` are used by the share requests, one each, the last repeats. */
function stubApi(...answers: Array<() => Promise<Response>>) {
  const queue = answers.length > 0 ? answers : [created];
  const fake = vi.fn((url: string, _init?: RequestInit) => {
    if (url !== "/api/share") return Promise.resolve(json(result));
    const next = queue.length > 1 ? queue.shift() : queue[0];
    return (next as () => Promise<Response>)();
  });
  vi.stubGlobal("fetch", fake);
  return fake;
}

const shareCalls = (fake: ReturnType<typeof stubApi>) =>
  fake.mock.calls.filter(([url]) => url === "/api/share");

function renderScreen() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ResultScreen resultId={RESULT_ID} />
    </QueryClientProvider>,
  );
}

const shareButton = () => screen.getByRole("button", { name: "แชร์ผลของฉัน" });
const dialog = () => screen.queryByRole("dialog");
const inCard = () => within(screen.getByRole("dialog"));
const linkField = () => inCard().getByRole("textbox") as HTMLInputElement;
const copyButton = () => inCard().getByRole("button", { name: "คัดลอกลิงก์" });
const spoken = () => inCard().getByRole("status").textContent;

async function shownResult(...answers: Array<() => Promise<Response>>) {
  const fake = stubApi(...answers);
  const view = renderScreen();
  await screen.findByRole("heading", { level: 1 });
  return { fake, ...view };
}

async function openCard(...answers: Array<() => Promise<Response>>) {
  const view = await shownResult(...answers);
  fireEvent.click(shareButton());
  await screen.findByRole("dialog");
  return view;
}

const press = (element: HTMLElement) => act(async () => void fireEvent.click(element));

// jsdom has no modal dialog, clipboard or share sheet: these stand in for the browser's.
function setNavigator(name: "clipboard" | "share", value: unknown) {
  Object.defineProperty(navigator, name, { configurable: true, value });
}
const clipboard = (writeText: (text: string) => Promise<void>) => {
  const fake = vi.fn(writeText);
  setNavigator("clipboard", { writeText: fake });
  return fake;
};
const shareSheet = (share: (data: ShareData) => Promise<void>) => {
  const fake = vi.fn(share);
  setNavigator("share", fake);
  return fake;
};
const showModal = vi.fn(function (this: HTMLDialogElement) {
  this.open = true;
});

beforeEach(() => {
  push.mockClear();
  localStorage.clear();
  localStorage.setItem(guestTokenKey(RESULT_ID), TOKEN);
  showModal.mockClear();
  HTMLDialogElement.prototype.showModal = showModal;
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    if (!this.open) return;
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
});
afterEach(() => {
  cleanup();
  pendingShare.forgetSession();
  forgetSessionTokens();
  delete (navigator as { clipboard?: unknown }).clipboard;
  delete (navigator as { share?: unknown }).share;
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("F4-1 AC1: the share button under the card", () => {
  it("shows the gold button and the warning line under the result card", async () => {
    await shownResult();
    const button = shareButton();
    expect(button.className).toContain("bg-primary");
    const card = screen.getByRole("heading", { level: 1 }).closest("article") as HTMLElement;
    expect(card.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(card.contains(button)).toBe(false);
    expect(screen.getByText(WARNING)).toBeTruthy();
  });

  it("has neither while the card is still face down, and both once it is turned", async () => {
    vi.useFakeTimers();
    issueRevealTicket(RESULT_ID);
    stubApi();
    const { container } = renderScreen();
    const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
    await advance(0);
    fireEvent.load(container.querySelector(`img[src="${PICTURE}"]`) as HTMLImageElement);
    await advance(REVEAL_TIMING.full.minWaitMs);
    expect(screen.queryByRole("button", { name: "แชร์ผลของฉัน" })).toBeNull();
    expect(screen.queryByText(WARNING)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "แตะเพื่อพลิกไพ่" }));
    await advance(REVEAL_TIMING.full.buildUpMs);
    await advance(REVEAL_TIMING.full.hushMs);
    expect(shareButton()).toBeTruthy();
    expect(screen.getByText(WARNING)).toBeTruthy();
    takeRevealTicket(RESULT_ID);
  });
});

describe("F4-1 AC2: asking for the link", () => {
  it("posts the result id with the guest token of this result in the header", async () => {
    const { fake } = await openCard();
    const [url, init] = shareCalls(fake)[0] as [string, RequestInit];
    expect(url).toBe("/api/share");
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("content-type")).toBe("application/json");
    expect(new Headers(init.headers).get("x-guest-token")).toBe(TOKEN);
    expect(JSON.parse(init.body as string)).toEqual({ resultId: RESULT_ID });
  });

  it("sends no X-Guest-Token header at all when this browser has no token (not an empty one)", async () => {
    localStorage.clear();
    const { fake } = await openCard();
    const [, init] = shareCalls(fake)[0] as [string, RequestInit];
    expect(new Headers(init.headers).has("x-guest-token")).toBe(false);
  });

  it("shows the button busy while the answer is on the way", async () => {
    await shownResult(() => new Promise<Response>(() => {}));
    await press(shareButton());
    await waitFor(() => expect(shareButton().getAttribute("aria-busy")).toBe("true"));
    expect(dialog()).toBeNull();
  });
});

describe("F4-1 Must never", () => {
  it("never puts the guest token in the link, the request address or the page address", async () => {
    const { fake, container } = await openCard();
    expect(linkField().value).toBe(`${location.origin}/share/${SHARE_TOKEN}`);
    expect(linkField().value).not.toContain(TOKEN);
    expect(location.href).not.toContain(TOKEN);
    expect(container.innerHTML).not.toContain(TOKEN);
    for (const [url] of fake.mock.calls) expect(url).not.toContain(TOKEN);
  });

  it("never creates a link by itself: none until the press, then exactly one request", async () => {
    const { fake } = await shownResult();
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 20))));
    expect(shareCalls(fake)).toHaveLength(0);
    await press(shareButton());
    expect(shareCalls(fake)).toHaveLength(1);
  });

  it("never sends more than one request for a burst of presses", async () => {
    const { fake } = await shownResult(() => new Promise<Response>(() => {}));
    const button = shareButton();
    // Three presses before React can redraw, then one more on the busy button.
    await act(async () => {
      button.click();
      button.click();
      button.click();
    });
    await press(shareButton());
    expect(shareCalls(fake)).toHaveLength(1);
  });
});

describe("F4-1 AC3: the invite card", () => {
  it.each([201, 200])("opens as a modal dialog on %s, with the small card, the link and the warning", async (status) => {
    await openCard(() => Promise.resolve(json({ shareToken: SHARE_TOKEN }, status)));
    expect(showModal).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("dialog", { name: "ชวนเพื่อนมาเทียบ" })).toBeTruthy();
    expect(screen.getByRole("dialog").querySelector(`img[src="${PICTURE}"]`)).toBeTruthy();
    expect(inCard().getByText("INTJ")).toBeTruthy();
    expect(inCard().getByText("บ้าน Foxwit")).toBeTruthy();
    expect(linkField().value).toBe(`${location.origin}/share/${SHARE_TOKEN}`);
    expect(linkField().readOnly).toBe(true);
    expect(copyButton().className).toContain("bg-primary");
    expect(inCard().getByText(WARNING)).toBeTruthy();
  });
});

describe("F4-1 AC4: copying the link", () => {
  it("copies the link and says 'คัดลอกแล้ว' with an icon, in a live region", async () => {
    const writeText = clipboard(() => Promise.resolve());
    await openCard();
    expect(spoken()).toBe("");
    await press(copyButton());
    expect(writeText).toHaveBeenCalledWith(`${location.origin}/share/${SHARE_TOKEN}`);
    expect(spoken()).toBe("คัดลอกแล้ว");
    expect(inCard().getByRole("status").querySelector("svg")).toBeTruthy();
  });

  it.each([
    ["the browser refuses", () => void clipboard(() => Promise.reject(new DOMException("no", "NotAllowedError")))],
    ["there is no clipboard", () => setNavigator("clipboard", undefined)],
  ])("says how to copy by hand and selects the link when %s", async (_name, arrange) => {
    arrange();
    await openCard();
    await press(copyButton());
    expect(spoken()).toBe("คัดลอกไม่ได้ กดค้างที่ลิงก์เพื่อคัดลอก");
    const field = linkField();
    expect(document.activeElement).toBe(field);
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, field.value.length]);
  });

  it("opens again after closing, with 'คัดลอกแล้ว' gone", async () => {
    clipboard(() => Promise.resolve());
    const { fake } = await openCard();
    await press(copyButton());
    expect(spoken()).toBe("คัดลอกแล้ว");
    await press(inCard().getByRole("button", { name: "ปิด" }));
    expect(dialog()).toBeNull();
    await press(shareButton());
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(spoken()).toBe("");
    expect(shareCalls(fake)).toHaveLength(2);
  });
});

describe("F4-1 AC5: sending to a friend", () => {
  const sendButton = () => inCard().queryByRole("button", { name: "ส่งให้เพื่อน" });

  it("hands the link to the device's share sheet", async () => {
    const share = shareSheet(() => Promise.resolve());
    await openCard();
    await press(sendButton() as HTMLElement);
    expect(share).toHaveBeenCalledWith(
      expect.objectContaining({ url: `${location.origin}/share/${SHARE_TOKEN}` }),
    );
    expect(spoken()).toBe("");
  });

  it("is hidden on a device that cannot share", async () => {
    await openCard();
    expect(sendButton()).toBeNull();
  });

  it("says nothing when the reader closes the share sheet", async () => {
    shareSheet(() => Promise.reject(new DOMException("cancelled", "AbortError")));
    await openCard();
    await press(sendButton() as HTMLElement);
    expect(spoken()).toBe("");
  });

  it("says to copy the link instead when sharing fails another way", async () => {
    shareSheet(() => Promise.reject(new DOMException("boom", "DataError")));
    await openCard();
    await press(sendButton() as HTMLElement);
    expect(spoken()).toBe("ส่งไม่สำเร็จ คัดลอกลิงก์แล้วส่งแทนนะ");
  });

  it("opens one share sheet for a double press", async () => {
    const share = shareSheet(() => new Promise<void>(() => {}));
    await openCard();
    await press(sendButton() as HTMLElement);
    await press(sendButton() as HTMLElement);
    expect(share).toHaveBeenCalledTimes(1);
  });
});

describe("F4-1 AC6: closing", () => {
  const closedAndBack = () => {
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(shareButton());
  };

  it("closes with the '✕ ปิด' button and gives the focus back", async () => {
    await openCard();
    const close = inCard().getByRole("button", { name: "ปิด" });
    expect(close.textContent).toBe("✕ปิด");
    await press(close);
    closedAndBack();
  });

  it("gives the focus back when the browser closes it (Esc)", async () => {
    await openCard();
    act(() => (screen.getByRole("dialog") as HTMLDialogElement).close());
    closedAndBack();
  });

  it("closes on a press and release on the backdrop", async () => {
    await openCard();
    const backdrop = screen.getByRole("dialog");
    fireEvent.pointerDown(backdrop);
    await press(backdrop);
    closedAndBack();
  });

  it("stays open for a press inside, also when it is released on the backdrop", async () => {
    await openCard();
    const backdrop = screen.getByRole("dialog");
    fireEvent.pointerDown(linkField());
    await press(backdrop);
    expect(dialog()).toBeTruthy();
    fireEvent.pointerDown(inCard().getByText("ชวนเพื่อนมาเทียบ"));
    await press(inCard().getByText("ชวนเพื่อนมาเทียบ"));
    expect(dialog()).toBeTruthy();
  });
});

describe("F4-1 AC7: the link could not be made", () => {
  it.each([
    ["a 404 with no code", () => Promise.resolve(json({}, 404))],
    ["a server error", () => Promise.resolve(json({ error: {} }, 500))],
    ["no network", () => Promise.reject(new TypeError("fetch failed"))],
    ["an answer of the wrong shape", () => Promise.resolve(json({ shareToken: "not-a-uuid" }, 201))],
    ["an answer that is not JSON", () => Promise.resolve(new Response("<html>", { status: 200 }))],
  ])("shows the error and 'ลองใหม่' under the button on %s, with no card and no second try", async (_name, failing) => {
    const { fake } = await shownResult(failing);
    await press(shareButton());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("สร้างลิงก์ไม่สำเร็จ");
    expect(shareButton().compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(alert).getByRole("button", { name: "ลองใหม่" })).toBeTruthy();
    expect(dialog()).toBeNull();
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 20))));
    expect(shareCalls(fake)).toHaveLength(1);
  });

  it("gives up on the link after the request timeout", async () => {
    const { fake } = await shownResult();
    const giveUp = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(giveUp.signal);
    fake.mockImplementation(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("late", "TimeoutError")));
        }),
    );
    await press(shareButton());
    expect(timeout).toHaveBeenCalledWith(REQUEST_TIMEOUT_MS);
    await act(async () => giveUp.abort());
    expect((await screen.findByRole("alert")).textContent).toContain("สร้างลิงก์ไม่สำเร็จ");
    expect(shareButton().getAttribute("aria-busy")).toBeNull();
  });

  it("keeps the box busy during 'ลองใหม่', then opens the card", async () => {
    let answer = () => {};
    const { fake } = await shownResult(
      () => Promise.resolve(json({ error: {} }, 500)),
      () => new Promise<Response>((resolve) => (answer = () => resolve(json({ shareToken: SHARE_TOKEN }, 200)))),
    );
    await press(shareButton());
    const retry = await screen.findByRole("button", { name: "ลองใหม่" });
    await press(retry);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "ลองใหม่" }).getAttribute("aria-busy")).toBe("true"),
    );
    await act(async () => answer());
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(shareCalls(fake)).toHaveLength(2);
  });
});

describe("a link that asking again cannot make", () => {
  it.each([
    [404, "RESULT_NOT_FOUND"],
    [400, "AUTH_REQUIRED"],
    [400, "INVALID_RESULT_ID"],
  ])("says the result is not found on %i %s, with no 'ลองใหม่'", async (status, code) => {
    const { fake } = await shownResult(() => Promise.resolve(json({ error: { code } }, status)));
    await press(shareButton());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("ไม่พบผลของคุณในเครื่องนี้");
    expect(screen.queryByRole("button", { name: "ลองใหม่" })).toBeNull();
    expect(dialog()).toBeNull();
    expect(shareCalls(fake)).toHaveLength(1);
  });
});

describe("F4-1 AC9: motion", () => {
  it("slides only for a reader who has not asked for less motion", async () => {
    await openCard();
    const classes = screen.getByRole("dialog").className.split(" ");
    const moving = classes.filter((name) => name.includes("animate-"));
    expect(moving).toHaveLength(1);
    expect(moving[0]).toMatch(/^motion-safe:animate-\[share-rise_/);
  });
});

describe("F4-1: the card opened while the celebration still plays", () => {
  const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  const phase = (container: HTMLElement) =>
    container.querySelector("[data-reveal]")?.getAttribute("data-reveal");

  async function openWhileCelebrating() {
    vi.useFakeTimers();
    issueRevealTicket(RESULT_ID);
    stubApi();
    const { container } = renderScreen();
    await advance(0);
    fireEvent.load(container.querySelector(`img[src="${PICTURE}"]`) as HTMLImageElement);
    await advance(REVEAL_TIMING.full.minWaitMs);
    fireEvent.click(screen.getByRole("button", { name: "แตะเพื่อพลิกไพ่" }));
    await advance(REVEAL_TIMING.full.buildUpMs);
    await advance(REVEAL_TIMING.full.hushMs);
    await advance(REVEAL_TIMING.full.flashMs + REVEAL_TIMING.full.turnMs);
    await press(shareButton());
    await advance(10);
    expect(phase(container)).toBe("celebrating");
    return container;
  }
  afterEach(() => takeRevealTicket(RESULT_ID));

  it("leaves Esc to the dialog: the key is not swallowed by the skip keys, and the card closes", async () => {
    const container = await openWhileCelebrating();
    const passed = fireEvent.keyDown(linkField(), { key: "Escape" });
    expect(passed).toBe(true);
    expect(phase(container)).toBe("celebrating");
    // What the browser does with an Escape nobody cancelled.
    act(() => (screen.getByRole("dialog") as HTMLDialogElement).close());
    expect(dialog()).toBeNull();
  });

  it("leaves Enter on the copy button to the button, and the copy works", async () => {
    const writeText = clipboard(() => Promise.resolve());
    const container = await openWhileCelebrating();
    const passed = fireEvent.keyDown(copyButton(), { key: "Enter" });
    expect(passed).toBe(true);
    expect(phase(container)).toBe("celebrating");
    await press(copyButton());
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(spoken()).toBe("คัดลอกแล้ว");
  });
});

describe("F4-3c: comparing with the friend whose link led to the test", () => {
  const PENDING = "mbti:pending-share:v1";
  const FRIEND = crypto.randomUUID();
  const compareButton = () => screen.queryByRole("button", { name: "เทียบกับเพื่อน" });

  it("puts 'เทียบกับเพื่อน' first and turns the share button into the second one", async () => {
    localStorage.setItem(PENDING, FRIEND);
    await shownResult();
    const compare = compareButton()!;
    expect(compare.className).toContain("bg-primary");
    expect(shareButton().className).toContain("border-base-content");
    expect(shareButton().className).not.toContain("bg-primary");
    expect(compare.compareDocumentPosition(shareButton()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(compare);
    expect(push).toHaveBeenCalledWith(`/share/${FRIEND}/compare?result=${RESULT_ID}`);
    expect(localStorage.getItem(PENDING)).toBe(FRIEND);
  });

  it("encodes a tampered link so that it stays one path segment", async () => {
    localStorage.setItem(PENDING, "x/../y?a=1#b");
    await shownResult();
    fireEvent.click(compareButton()!);
    expect(push).toHaveBeenCalledWith(`/share/x%2F..%2Fy%3Fa%3D1%23b/compare?result=${RESULT_ID}`);
  });

  it.each<[string, () => void]>([
    ["no link is remembered", () => {}],
    [
      "this result has no token on the device",
      () => {
        localStorage.clear();
        localStorage.setItem(PENDING, FRIEND);
      },
    ],
  ])("stays as before when %s", async (_name, arrange) => {
    arrange();
    await shownResult();
    expect(compareButton()).toBeNull();
    expect(shareButton().className).toContain("bg-primary");
  });

  it("offers it with storage blocked", async () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new Error("blocked");
    });
    writeGuestToken(null, RESULT_ID, TOKEN);
    pendingShare.write(null, FRIEND);
    await shownResult();
    expect(compareButton()).toBeTruthy();
  });
});
