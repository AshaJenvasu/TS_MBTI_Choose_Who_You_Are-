// @vitest-environment jsdom
import { focusManager, onlineManager } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Providers } from "@/shared/providers/providers";
import { REQUEST_TIMEOUT_MS } from "@/shared/utils/request-timeout";
import { SharedResultScreen } from "./shared-result-screen";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

// Made up afresh on every run: nothing here is a real token or id.
const shareToken = crypto.randomUUID();
const guestToken = crypto.randomUUID();
const resultId = crypto.randomUUID();

const view = {
  mbtiType: "INTJ",
  character: {
    name: "INTJ",
    imageUrl: "/characters/intj.webp",
    tagline: "คนที่วางแผนไว้ล่วงหน้าสามก้าวเสมอ",
    body: "เงียบๆ แต่หัวไม่เคยหยุดคิด",
  },
  house: "Foxwit",
  goldenPair: "ENTP",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const found = () => Promise.resolve(json(view));
const status = (code: number) => () => Promise.resolve(json({ error: { code: "X", message: "x" } }, code));

/** `answers` are used one per request, the last one repeats. */
function stubApi(...answers: Array<() => Promise<Response>>) {
  const queue = [...answers];
  const fake = vi.fn((_url: string, _init?: RequestInit) => {
    const next = queue.length > 1 ? queue.shift() : queue[0];
    return (next as () => Promise<Response>)();
  });
  vi.stubGlobal("fetch", fake);
  return fake;
}

// The app's own query client settings: what the screen does not switch off would happen here.
const renderScreen = (token: string = shareToken) =>
  render(
    <Providers>
      <SharedResultScreen shareToken={token} />
    </Providers>,
  );

const loaded = () => screen.findByRole("heading", { level: 1, name: "ไพ่ของ Anonymous" });
const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 20))));

beforeEach(() => {
  push.mockClear();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  focusManager.setFocused(undefined);
  onlineManager.setOnline(true);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the request of a shared link", () => {
  it("asks for the link with no header and no cookie, even with a guest token stored", async () => {
    localStorage.setItem(`mbti:guest-token:v1:${resultId}`, guestToken);
    const fake = stubApi(found);
    renderScreen();
    await loaded();
    expect(fake).toHaveBeenCalledTimes(1);
    const [url, init] = fake.mock.calls[0] ?? [];
    expect(url).toBe(`/api/share/${shareToken}`);
    expect(init?.headers).toBeUndefined();
    expect(init?.credentials).toBe("omit");
    expect(init?.body).toBeUndefined();
  });

  it("encodes a made-up token so that it stays one path segment", async () => {
    const fake = stubApi(status(400));
    renderScreen("../results/x?a=1#b");
    await screen.findByText("ไม่พบลิงก์นี้");
    expect(fake.mock.calls[0]?.[0]).toBe("/api/share/..%2Fresults%2Fx%3Fa%3D1%23b");
  });
});

describe("a link that opens", () => {
  it("shows heading, card, tagline, golden pair, button, line and about box in that order", async () => {
    stubApi(found);
    const { container } = renderScreen();
    await loaded();
    const text = container.textContent ?? "";
    const places = [
      "ไพ่ของ Anonymous",
      "INTJ",
      "บ้าน Foxwit",
      view.character.tagline,
      "คู่ทองของเพื่อน",
      "ENTP",
      "ความเข้ากันนี้ตามความนิยมในชุมชน MBTI",
      "ทำแบบทดสอบ แล้วมาเทียบกัน",
      "รู้ว่าคุณกับเพื่อนเข้ากันแค่ไหน",
      "รู้จักเพื่อนอีกนิด",
      view.character.body,
    ].map((words) => text.indexOf(words));
    expect(places).not.toContain(-1);
    expect(places).toEqual([...places].sort((a, b) => a - b));
    expect(screen.getByRole("img", { name: "รูปสำรองของ INTJ" })).toBeTruthy();
    expect(container.querySelector("img")?.getAttribute("src")).toBe(view.character.imageUrl);
  });

  it("takes the colour of the result's house", async () => {
    stubApi(found);
    const { container } = renderScreen();
    await loaded();
    expect(container.querySelector("[data-house]")?.getAttribute("data-house")).toBe("Foxwit");
  });

  it("shows no result id, axis share or owner, even if the answer carries them", async () => {
    stubApi(() =>
      Promise.resolve(
        json({ ...view, resultId, breakdown: { ei: 37, sn: 41, tf: 83, jp: 71 }, ownerName: "สมชาย" }),
      ),
    );
    const { container } = renderScreen();
    await loaded();
    for (const hidden of [resultId, "37", "83", "%", "สมชาย"]) expect(container.textContent).not.toContain(hidden);
  });

  it("sends the visitor to the front door from the main button", async () => {
    stubApi(found);
    renderScreen();
    await loaded();
    fireEvent.click(screen.getByRole("button", { name: "ทำแบบทดสอบ แล้วมาเทียบกัน" }));
    expect(push).toHaveBeenCalledWith("/");
  });
});

describe("a link that does not open", () => {
  it("says it is opening while it waits", () => {
    stubApi(() => new Promise<Response>(() => {}));
    renderScreen();
    expect(screen.getByRole("status").textContent).toContain("กำลังเปิดไพ่ของเพื่อน…");
  });

  it.each([400, 404])("says the link is not found on %i and offers the test", async (code) => {
    stubApi(status(code));
    renderScreen();
    await screen.findByText("ไม่พบลิงก์นี้");
    expect(screen.queryByRole("button", { name: "ลองใหม่" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "ไปทำแบบทดสอบ" }));
    expect(push).toHaveBeenCalledWith("/");
  });

  it.each<[string, () => Promise<Response>]>([
    ["500", status(500)],
    ["403", status(403)],
    ["no network", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["a body that is not JSON", () => Promise.resolve(new Response("<html>", { status: 200 }))],
    ["an unknown house", () => Promise.resolve(json({ ...view, house: "Gryffin" }))],
    ["a missing field", () => Promise.resolve(json({ mbtiType: "INTJ" }))],
  ])("says it could not open on %s, with a retry and only one request", async (_name, answer) => {
    const fake = stubApi(answer);
    renderScreen();
    await screen.findByText("เปิดลิงก์ไม่สำเร็จ");
    expect(screen.getByRole("button", { name: "ลองใหม่" })).toBeTruthy();
    await settle();
    expect(fake).toHaveBeenCalledTimes(1);
  });

  it("gives up after the request timeout", async () => {
    const giveUp = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(giveUp.signal);
    const fake = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("late", "TimeoutError")));
        }),
    );
    vi.stubGlobal("fetch", fake);
    renderScreen();
    await settle();
    expect(timeout).toHaveBeenCalledWith(REQUEST_TIMEOUT_MS);
    await act(async () => giveUp.abort());
    await screen.findByText("เปิดลิงก์ไม่สำเร็จ");
  });

  it("does not ask again by itself when the tab is focused or the network returns", async () => {
    const fake = stubApi(status(500), found);
    renderScreen();
    await screen.findByText("เปิดลิงก์ไม่สำเร็จ");
    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
      onlineManager.setOnline(false);
      onlineManager.setOnline(true);
    });
    await settle();
    expect(fake).toHaveBeenCalledTimes(1);
  });

  it("opens the card when 'ลองใหม่' works", async () => {
    const fake = stubApi(status(500), found);
    renderScreen();
    fireEvent.click(await screen.findByRole("button", { name: "ลองใหม่" }));
    await loaded();
    expect(fake).toHaveBeenCalledTimes(2);
  });
});
