// @vitest-environment jsdom
import { onlineManager } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DRAFT_STORAGE_KEY } from "@/features/assessment/schemas/draft-answers.schema";
import { Providers } from "@/shared/providers/providers";
import { QuizScreen } from "./quiz-screen";
import { ResultScreen } from "./result-screen";

// With the app's own Providers: what the reader's browser does with no network is set there.
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const RESULT_ID = "7b1f3c0e-5d0a-4c53-9a39-0a3c2b8d1e11";
const questions = Array.from({ length: 36 }, (_, i) => ({
  id: i + 1,
  scene: `ฉากที่ ${i + 1}`,
  left: "ซ้าย",
  right: "ขวา",
}));

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

let online = true;
/** What react-query hears from the browser's online and offline events. */
function connect(value: boolean) {
  online = value;
  onlineManager.setOnline(value);
}

/** As the browser does it: with no network a request fails at once. */
const fetchSpy = vi.fn((url: string) => {
  if (!online) return Promise.reject(new TypeError("Failed to fetch"));
  if (url === "/api/questions") return Promise.resolve(json({ questions }));
  if (url === "/api/test/submit") {
    return Promise.resolve(json({ resultId: RESULT_ID, guestToken: null }, 201));
  }
  return Promise.resolve(json({ error: {} }, 404));
});
const calls = (path: string) => fetchSpy.mock.calls.filter(([url]) => url.startsWith(path)).length;
/** Long enough for anything that waited for the network to have been sent. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

beforeEach(() => {
  localStorage.clear();
  push.mockClear();
  fetchSpy.mockClear();
  vi.stubGlobal("fetch", fetchSpy);
});
afterEach(() => {
  cleanup();
  connect(true);
  vi.unstubAllGlobals();
});

describe("no network", () => {
  it("loading the questions ends in the error, waits, and loads on 'ลองใหม่'", async () => {
    connect(false);
    render(<QuizScreen />, { wrapper: Providers });
    expect((await screen.findByRole("alert")).textContent).toMatch(/โหลดคำถามไม่สำเร็จ/);

    connect(true);
    await settle();
    expect(calls("/api/questions")).toBe(1);

    fireEvent.click(screen.getByRole("button", { name: "ลองใหม่" }));
    expect(await screen.findByRole("radiogroup")).toBeTruthy();
  });

  it("a send ends in the error, is not sent by itself later, and goes on 'ส่งอีกครั้ง'", async () => {
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify({ version: 2, answers: Object.fromEntries(questions.map((q) => [q.id, 3])) }));
    render(<QuizScreen />, { wrapper: Providers });
    const send = await screen.findByRole("button", { name: "ส่งคำตอบ" });

    connect(false);
    fireEvent.click(send);
    expect((await screen.findByRole("alert")).textContent).toMatch(/ส่งคำตอบไม่สำเร็จ/);
    expect(send.getAttribute("aria-busy")).toBeNull();

    connect(true);
    await settle();
    expect(calls("/api/test/submit")).toBe(1);
    expect(push).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "ส่งอีกครั้ง" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith(`/result/${RESULT_ID}`));
  });

  it("loading a result ends in the error, waits, and loads on 'ลองใหม่'", async () => {
    connect(false);
    render(<ResultScreen resultId={RESULT_ID} />, { wrapper: Providers });
    expect((await screen.findByRole("alert")).textContent).toMatch(/โหลดผลไม่สำเร็จ/);

    connect(true);
    await settle();
    expect(calls("/api/results/")).toBe(1);

    fireEvent.click(screen.getByRole("button", { name: "ลองใหม่" }));
    // The server answers now (404): the request went out.
    expect(await screen.findByText("ไม่พบผลนี้")).toBeTruthy();
  });
});
