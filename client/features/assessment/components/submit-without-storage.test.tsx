// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetSessionTokens } from "@/features/assessment/hooks/guest-token-storage";
import { REVEAL_TIMING } from "@/features/assessment/hooks/reveal-phase";
import { QuizScreen } from "./quiz-screen";
import { ResultScreen } from "./result-screen";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

// Sending the quiz and then opening the result page, with a browser that cannot keep the token.
const RESULT_ID = "7b1f3c0e-5d0a-4c53-9a39-0a3c2b8d1e11";
const TOKEN = "0c2a2b74-6bd6-4c0e-a4a2-6f2e4d3b9d10";
const questions = Array.from({ length: 36 }, (_, i) => ({
  id: i + 1,
  scene: `ฉากที่ ${i + 1}`,
  left: `ซ้ายข้อ ${i + 1}`,
  right: `ขวาข้อ ${i + 1}`,
}));
const result = {
  mbtiType: "INTJ",
  character: { name: "INTJ", imageUrl: "/placeholder/intj.png", tagline: "แท็กไลน์", body: "เนื้อหา" },
  house: "Foxwit",
  goldenPair: "ENTP",
  compatibleTypes: ["ENFP"],
  challengingTypes: ["ESFP"],
  breakdown: { ei: 30, sn: 40, tf: 80, jp: 70 },
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** The real server's rule: a result opens only with the right X-Guest-Token. */
function stubServer() {
  const fake = vi.fn((url: string, init?: RequestInit) => {
    if (url === "/api/questions") return Promise.resolve(json({ questions }));
    if (url === "/api/test/submit") {
      return Promise.resolve(json({ resultId: RESULT_ID, guestToken: TOKEN }, 201));
    }
    if (url === `/api/results/${RESULT_ID}`) {
      const sent = new Headers(init?.headers).get("x-guest-token");
      return Promise.resolve(
        sent === TOKEN ? json(result) : json({ error: { code: "AUTH_REQUIRED" } }, 400),
      );
    }
    return Promise.reject(new Error(`unexpected ${url}`));
  });
  vi.stubGlobal("fetch", fake);
}

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

/** Answers 36 questions, sends, and follows the push to the result page (same page session). */
async function sendThenOpenResult() {
  render(
    <QueryClientProvider client={client()}>
      <QuizScreen />
    </QueryClientProvider>,
  );
  await screen.findByRole("radiogroup");
  for (let i = 0; i < 36; i++) {
    fireEvent.click((screen.getAllByRole("radio") as HTMLInputElement[])[i % 5]!);
    if (i < 35) fireEvent.click(screen.getByRole("button", { name: "ข้อถัดไป" }));
  }
  fireEvent.click(screen.getByRole("button", { name: "ส่งคำตอบ" }));
  await waitFor(() => expect(push).toHaveBeenCalledWith(`/result/${RESULT_ID}`));
  expect(String(push.mock.calls[0]?.[0])).not.toContain(TOKEN);
  cleanup();
  render(
    <QueryClientProvider client={client()}>
      <ResultScreen resultId={RESULT_ID} />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(document.querySelector("img")).toBeTruthy());
  fireEvent.load(document.querySelector("img") as HTMLImageElement);
  fireEvent.click(
    await screen.findByRole("button", { name: "แตะเพื่อพลิกไพ่" }, { timeout: REVEAL_TIMING.full.minWaitMs + 1500 }),
  );
  // Skip the reveal show: this file is about the result opening, not about the animation.
  fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });
}

beforeEach(() => {
  push.mockClear();
  stubServer();
});
afterEach(() => {
  cleanup();
  forgetSessionTokens();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (window as { localStorage?: Storage }).localStorage;
});

describe("send, then see the result, when the browser cannot keep the token", () => {
  it("storage is null: the result still opens in this page session", async () => {
    Object.defineProperty(window, "localStorage", { configurable: true, get: () => null });
    await sendThenOpenResult();
    expect((await screen.findByRole("heading", { level: 1 })).textContent).toBe("INTJ");
    expect(screen.queryByText("ไม่พบผลนี้")).toBeNull();
  });

  it("storage cannot be read (the getter throws): the result still opens", async () => {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get: () => {
        throw new Error("blocked");
      },
    });
    await sendThenOpenResult();
    expect((await screen.findByRole("heading", { level: 1 })).textContent).toBe("INTJ");
  });

  it("setItem throws: the result still opens", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    await sendThenOpenResult();
    expect((await screen.findByRole("heading", { level: 1 })).textContent).toBe("INTJ");
  });
});
