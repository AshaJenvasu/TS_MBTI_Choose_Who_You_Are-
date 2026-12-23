// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchQuestions } from "@/features/assessment/api/questions";
import { orderQuestions } from "@/features/assessment/hooks/question-order";
import { DRAFT_STORAGE_KEY } from "@/features/assessment/schemas/draft-answers.schema";
import { QuizScreen } from "./quiz-screen";

// F1-1c: a picked answer stays lit for 350ms, then the next question comes by itself.
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
// The real request, except where a test hands the screen a set of another length.
vi.mock("@/features/assessment/api/questions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/assessment/api/questions")>();
  return { ...actual, fetchQuestions: vi.fn(actual.fetchQuestions) };
});
// Same here: the real order refuses a set that is not 36 long.
vi.mock("@/features/assessment/hooks/question-order", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/assessment/hooks/question-order")>();
  return { ...actual, orderQuestions: vi.fn(actual.orderQuestions) };
});

const questions = Array.from({ length: 36 }, (_, i) => ({
  id: i + 1,
  scene: `ฉากที่ ${i + 1}`,
  left: `ซ้ายข้อ ${i + 1}`,
  right: `ขวาข้อ ${i + 1}`,
}));

function stubQuestions() {
  const fake = vi.fn(() =>
    Promise.resolve(
      new Response(JSON.stringify({ questions }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    ),
  );
  vi.stubGlobal("fetch", fake);
  return fake;
}

function renderScreen() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <QuizScreen />
    </QueryClientProvider>,
  );
}

/** Renders with real timers until the questions are here, then hands the clock to the test. */
async function start() {
  renderScreen();
  await screen.findByRole("radiogroup");
  vi.useFakeTimers();
}

const radios = () => screen.getAllByRole("radio") as HTMLInputElement[];
const heading = () => screen.getByRole("heading", { level: 2 });
const card = (n: number) => screen.queryByText(`ไพ่ใบที่ ${n}`);
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const saved = () => JSON.parse(localStorage.getItem(DRAFT_STORAGE_KEY) ?? "null")?.answers;

// The events a real browser sends, in its order. jsdom sends none of them by itself.
/** A finger or a mouse on an answer: pointerdown, then click. */
function tap(value: number) {
  const radio = radios()[value - 1]!;
  fireEvent.pointerDown(radio);
  fireEvent.click(radio);
}
/** An arrow key in the group: the browser checks the next radio with a click inside the keydown. */
function arrow(from: number, to: number) {
  fireEvent.keyDown(radios()[from - 1]!, { key: "ArrowRight" });
  fireEvent.click(radios()[to - 1]!);
  fireEvent.keyUp(radios()[to - 1]!, { key: "ArrowRight" });
}
/** Enter on a radio: the browser sends no click. */
function enter(value: number) {
  fireEvent.keyDown(radios()[value - 1]!, { key: "Enter" });
  fireEvent.keyUp(radios()[value - 1]!, { key: "Enter" });
}

/** Space on a radio that is already checked: the browser sends no click. */
function spaceOnChecked(value: number) {
  fireEvent.keyDown(radios()[value - 1]!, { key: " " });
  fireEvent.keyUp(radios()[value - 1]!, { key: " " });
}

/** What the page's live regions say now. */
const liveRegions = () => Array.from(document.querySelectorAll("[aria-live]"));
const spoken = () => liveRegions().map((region) => region.textContent ?? "");

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("F1-1c: picking an answer goes on by itself", () => {
  it("shows the next question 350ms after the pick, and not before", async () => {
    stubQuestions();
    await start();
    tap(3);
    await wait(349);
    expect(card(1)).toBeTruthy();
    expect(radios()[2]!.checked).toBe(true);
    await wait(1);
    expect(card(2)).toBeTruthy();
    expect(card(1)).toBeNull();
  });

  it("goes on after Enter on an answer, and keeps that answer", async () => {
    stubQuestions();
    await start();
    enter(3);
    expect(saved()).toEqual({ "1": 3 });
    await wait(350);
    expect(card(2)).toBeTruthy();
  });

  it("goes on after Space on the answer the arrow keys stopped on", async () => {
    stubQuestions();
    await start();
    arrow(1, 2);
    spaceOnChecked(2);
    await wait(350);
    expect(card(2)).toBeTruthy();
    expect(saved()).toEqual({ "1": 2 });
  });

  it("goes on after tapping the answer that is already picked", async () => {
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify({ version: 2, answers: { "1": 4 } }));
    stubQuestions();
    await start();
    fireEvent.click(button("ข้อก่อนหน้า"));
    expect(card(1)).toBeTruthy();
    expect(radios()[3]!.checked).toBe(true);
    tap(4);
    await wait(350);
    expect(card(2)).toBeTruthy();
  });

  it("goes on one question only after quick taps, with the last tap as the answer", async () => {
    stubQuestions();
    await start();
    tap(2);
    await wait(200);
    tap(4);
    await wait(200);
    tap(5);
    await wait(349);
    expect(card(1)).toBeTruthy();
    await wait(1);
    expect(card(2)).toBeTruthy();
    await wait(1000);
    expect(card(2)).toBeTruthy();
    expect(saved()).toEqual({ "1": 5 });
  });

  it("still goes on after a tap that follows browsing with the arrow keys", async () => {
    stubQuestions();
    await start();
    arrow(1, 2);
    tap(2);
    await wait(350);
    expect(card(2)).toBeTruthy();
  });

  it("can go back after it went on, with the answer kept", async () => {
    stubQuestions();
    await start();
    tap(2);
    await wait(350);
    expect(card(2)).toBeTruthy();
    fireEvent.click(button("ข้อก่อนหน้า"));
    expect(card(1)).toBeTruthy();
    expect(radios()[1]!.checked).toBe(true);
  });

  it("plays the entrance only for readers who allow motion", async () => {
    stubQuestions();
    await start();
    const animated = Array.from(document.querySelectorAll('[class*="animate-"]'));
    expect(animated.some((element) => element.contains(heading()))).toBe(true);
    const tokens = animated.flatMap((element) =>
      Array.from(element.classList).filter((token) => token.includes("animate-")),
    );
    expect(tokens.every((token) => token.startsWith("motion-safe:"))).toBe(true);
  });
});

describe("F1-1c: what does not go on by itself (guards)", () => {
  it("does not go on while the arrow keys browse the answers", async () => {
    stubQuestions();
    await start();
    arrow(1, 2);
    await wait(1000);
    expect(card(1)).toBeTruthy();
    expect(radios()[1]!.checked).toBe(true);
  });

  it("an arrow key stops a pick that is waiting to go on", async () => {
    stubQuestions();
    await start();
    tap(3);
    await wait(200);
    arrow(3, 4);
    await wait(1000);
    expect(card(1)).toBeTruthy();
    expect(radios()[3]!.checked).toBe(true);
  });

  it("does not send by itself on the 36th question, and the send button opens as before", async () => {
    const fetch = stubQuestions();
    await start();
    for (let i = 0; i < 35; i++) {
      tap(3);
      fireEvent.click(button("ข้อถัดไป"));
    }
    expect(card(36)).toBeTruthy();
    tap(3);
    await wait(1000);
    expect(card(36)).toBeTruthy();
    expect(radios()[2]!.checked).toBe(true);
    expect(button("ส่งคำตอบ").disabled).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("does not jump back after 'ข้อก่อนหน้า' is pressed while a pick waits", async () => {
    stubQuestions();
    await start();
    fireEvent.click(button("ข้อถัดไป"));
    expect(card(2)).toBeTruthy();
    tap(3);
    await wait(200);
    fireEvent.click(button("ข้อก่อนหน้า"));
    await wait(1000);
    expect(card(1)).toBeTruthy();
  });

  it("drops the waiting timer of a question that is left by 'ข้อถัดไป'", async () => {
    stubQuestions();
    await start();
    tap(3);
    await wait(100);
    fireEvent.click(button("ข้อถัดไป"));
    fireEvent.click(button("ข้อถัดไป"));
    expect(card(3)).toBeTruthy();
    // A timer left from card 1 would now pull the reader back to card 2.
    await wait(1000);
    expect(card(3)).toBeTruthy();
  });

  it("saves the answer before going on, and it is still there after a reload", async () => {
    stubQuestions();
    await start();
    tap(5);
    expect(saved()).toEqual({ "1": 5 });
    await wait(350);
    cleanup();
    vi.useRealTimers();

    renderScreen();
    await screen.findByRole("radiogroup");
    expect(card(2)).toBeTruthy();
    fireEvent.click(button("ข้อก่อนหน้า"));
    expect(radios()[4]!.checked).toBe(true);
  });
});

describe("F1-1c: focus and what a screen reader hears", () => {
  it("moves the focus to the new question's heading when it went on by itself", async () => {
    stubQuestions();
    await start();
    tap(3);
    await wait(350);
    expect(heading().textContent).not.toBe("ฉากที่ 1");
    expect(document.activeElement).toBe(heading());
  });

  it("leaves the focus on 'ข้อถัดไป' and 'ข้อก่อนหน้า' when they are pressed (guard)", async () => {
    stubQuestions();
    await start();
    button("ข้อถัดไป").focus();
    fireEvent.click(button("ข้อถัดไป"));
    expect(card(2)).toBeTruthy();
    expect(document.activeElement).toBe(button("ข้อถัดไป"));
    button("ข้อก่อนหน้า").focus();
    fireEvent.click(button("ข้อก่อนหน้า"));
    expect(card(1)).toBeTruthy();
    expect(document.activeElement).toBe(button("ข้อก่อนหน้า"));
  });

  it("says the new card and the answered count when it went on, counting the pick, and only then", async () => {
    stubQuestions();
    await start();
    const before = liveRegions();
    tap(3);
    await wait(349);
    expect(spoken().join(" ")).not.toMatch(/ไพ่ใบที่/);
    await wait(1);
    expect(spoken()).toContain("ไพ่ใบที่ 2 · ตอบแล้ว 1/36");
    // Already in the page before it spoke: a region added with its words is not read out.
    const region = liveRegions().find((r) => r.textContent === "ไพ่ใบที่ 2 · ตอบแล้ว 1/36");
    expect(before).toContain(region);
    // Picking on the new card does not change what it says.
    tap(4);
    expect(spoken()).toContain("ไพ่ใบที่ 2 · ตอบแล้ว 1/36");
  });

  it("takes the total it says from the number of questions", async () => {
    vi.mocked(fetchQuestions).mockResolvedValueOnce({ questions: questions.slice(0, 5) });
    vi.mocked(orderQuestions).mockImplementationOnce((set) => [...set]);
    await start();
    fireEvent.click(button("ข้อถัดไป"));
    expect(spoken()).toContain("ไพ่ใบที่ 2 · ตอบแล้ว 0/5");
  });

  it("says the new card and the answered count when 'ข้อถัดไป' or 'ข้อก่อนหน้า' is pressed", async () => {
    stubQuestions();
    await start();
    fireEvent.click(button("ข้อถัดไป"));
    expect(spoken()).toContain("ไพ่ใบที่ 2 · ตอบแล้ว 0/36");
    fireEvent.click(button("ข้อก่อนหน้า"));
    expect(spoken()).toContain("ไพ่ใบที่ 1 · ตอบแล้ว 0/36");
  });
});
