// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTimeoutSignal, hangingFetch } from "@/features/assessment/api/testing/hanging-request";
import { DRAFT_STORAGE_KEY } from "@/features/assessment/schemas/draft-answers.schema";
import { QuizScreen } from "./quiz-screen";

// The screen sends the reader to the result page; these tests do not follow it.
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const questions = Array.from({ length: 36 }, (_, i) => ({
  id: i + 1,
  scene: `ฉากที่ ${i + 1}`,
  left: `ซ้ายข้อ ${i + 1}`,
  right: `ขวาข้อ ${i + 1}`,
}));

// The five steps in value order: 1 leans to the left side the most, 5 to the right side.
const STEPS = ["เอนฝั่งซ้ายมาก", "ค่อนไปซ้าย", "กลางๆ", "ค่อนไปขวา", "เอนฝั่งขวามาก"];

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function stubQuestions(body: unknown = { questions }, status = 200) {
  const fake = vi.fn(() => Promise.resolve(jsonResponse(body, status)));
  vi.stubGlobal("fetch", fake);
  return fake;
}

function renderScreen() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={client}>
      <QuizScreen />
    </QueryClientProvider>,
  );
  return { ...view, client };
}

/** What happens when the tab comes back to the front: react-query asks for the questions again. */
async function failingRefetch(client: QueryClient) {
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("fetch failed"))));
  await act(async () => {
    await client.refetchQueries({ queryKey: ["questions"] });
    // react-query tells the screen on a timer, not at once: let that timer run inside act.
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  // The test means nothing unless the reload really failed while the old questions were kept.
  const state = client.getQueryState(["questions"]);
  expect(state?.status).toBe("error");
  expect(state?.data).toBeTruthy();
}

const radios = () => screen.getAllByRole("radio") as HTMLInputElement[];
const answer = (value: number) => fireEvent.click(radios()[value - 1]!);
const next = () => fireEvent.click(screen.getByRole("button", { name: "ข้อถัดไป" }));
const submit = () => screen.getByRole("button", { name: "ส่งคำตอบ" }) as HTMLButtonElement;

async function ready() {
  await screen.findByRole("radiogroup");
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("QuizScreen: loading and failing (AC2)", () => {
  it("shows a loading state while the questions are on the way", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
    renderScreen();
    expect(screen.getByRole("status").textContent).toMatch(/กำลังโหลดคำถาม/);
  });

  it.each([
    ["a server error", () => stubQuestions({ error: { code: "INTERNAL_SERVER_ERROR" } }, 500)],
    [
      "no network",
      () => vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("fetch failed")))),
    ],
    ["a body of the wrong shape", () => stubQuestions({ questions: [{ id: 1 }] })],
    ["the old 24 one-sentence questions", () =>
      stubQuestions({
        questions: Array.from({ length: 24 }, (_, i) => ({ id: i + 1, text: `คำถามที่ ${i + 1}` })),
      }),
    ],
    ["24 two-sided questions (not 36)", () => stubQuestions({ questions: questions.slice(0, 24) })],
    ["37 questions (not 36)", () =>
      stubQuestions({ questions: [...questions, { id: 37, scene: "x", left: "l", right: "r" }] }),
    ],
  ])("shows a Thai message and a retry button on %s", async (_name, arrange) => {
    arrange();
    renderScreen();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/โหลดคำถามไม่สำเร็จ/);
    expect(screen.getByRole("button", { name: "ลองใหม่" })).toBeTruthy();
  });

  it("shows a Thai message and a retry button for an empty list", async () => {
    stubQuestions({ questions: [] });
    renderScreen();
    expect((await screen.findByRole("alert")).textContent).toMatch(/ยังไม่มีคำถาม/);
    expect(screen.getByRole("button", { name: "ลองใหม่" })).toBeTruthy();
  });

  it("asks the server again when retry is pressed, and then shows the quiz", async () => {
    const fake = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: {} }, 500))
      .mockResolvedValueOnce(jsonResponse({ questions }));
    vi.stubGlobal("fetch", fake);
    renderScreen();
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "ลองใหม่" }));
    await ready();
    expect(fake).toHaveBeenCalledTimes(2);
  });
});

describe("QuizScreen: answering (AC1)", () => {
  it("shows one scene as the heading, both sides, and the five steps in value order", async () => {
    stubQuestions();
    renderScreen();
    await ready();
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("ฉากที่ 1");
    expect(screen.getByText("ซ้ายข้อ 1")).toBeTruthy();
    expect(screen.getByText("ขวาข้อ 1")).toBeTruthy();
    expect(radios().map((r) => r.value)).toEqual(["1", "2", "3", "4", "5"]);
    STEPS.forEach((step, i) => {
      expect((screen.getByRole("radio", { name: step }) as HTMLInputElement).value).toBe(
        String(i + 1),
      );
    });
  });

  it("puts the left side before the right side (the words ซ้าย/ขวา in the steps stay true)", async () => {
    stubQuestions();
    renderScreen();
    await ready();
    const left = screen.getByText("ซ้ายข้อ 1");
    const right = screen.getByText("ขวาข้อ 1");
    expect(left.compareDocumentPosition(right) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(radios()[0]!.labels?.[0]?.textContent).toMatch(/ซ้าย/);
    expect(radios()[4]!.labels?.[0]?.textContent).toMatch(/ขวา/);
  });

  it("gives a screen reader the scene as the group name and both sides, saying which is which", async () => {
    stubQuestions();
    renderScreen();
    await ready();
    expect(
      screen.getByRole("radiogroup", {
        name: "ฉากที่ 1",
        description: /ฝั่งซ้าย.*ซ้ายข้อ 1.*ฝั่งขวา.*ขวาข้อ 1/,
      }),
    ).toBeTruthy();
  });

  it("shows the progress as answered/total and moves it when an answer is picked", async () => {
    stubQuestions();
    renderScreen();
    await ready();
    expect(screen.getByText("ตอบแล้ว 0/36")).toBeTruthy();
    answer(4);
    expect(screen.getByText("ตอบแล้ว 1/36")).toBeTruthy();
    expect(radios()[3]!.checked).toBe(true);
  });

  it("shows which card is on screen, and follows next", async () => {
    stubQuestions();
    renderScreen();
    await ready();
    expect(screen.getByText("ไพ่ใบที่ 1")).toBeTruthy();
    next();
    expect(screen.getByText("ไพ่ใบที่ 2")).toBeTruthy();
    expect(screen.queryByText("ไพ่ใบที่ 1")).toBeNull();
  });

  it("has no 'ข้อ N จาก 36' and no 'N / 36' in the top row (DESIGN.md, top row)", async () => {
    stubQuestions();
    renderScreen();
    await ready();
    const text = document.body.textContent ?? "";
    expect(text).not.toMatch(/ข้อ \d+ จาก/);
    expect(text).not.toMatch(/\d+ \/ 36/);
  });

  it("keeps the page heading for screen readers but hides it from the eye", async () => {
    stubQuestions();
    renderScreen();
    await ready();
    const heading = screen.getByRole("heading", { level: 1, name: "แบบทดสอบ" });
    expect(heading.className).toMatch(/\bsr-only\b/);
  });

  it("puts a decorative star above the question, hidden from screen readers", async () => {
    stubQuestions();
    renderScreen();
    await ready();
    const question = screen.getByRole("heading", { level: 2 });
    const star = question.parentElement?.querySelector("svg");
    expect(star?.getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByRole("radiogroup").getAttribute("aria-labelledby")).toBe(question.id);
  });

  it("marks the chosen answer with ✦ (not by colour alone), and only that one", async () => {
    stubQuestions();
    renderScreen();
    await ready();
    const marks = () => radios().map((r) => (r.labels?.[0]?.textContent ?? "").includes("✦"));
    expect(marks()).toEqual([false, false, false, false, false]);
    answer(4);
    expect(marks()).toEqual([false, false, false, true, false]);
    answer(2);
    expect(marks()).toEqual([false, true, false, false, false]);
    const mark = radios()[1]!.labels?.[0]?.querySelector('[aria-hidden="true"]');
    expect(mark?.textContent).toBe("✦");
    next();
    expect(marks()).toEqual([false, false, false, false, false]);
  });

  it("does not show the questions in id order (axes are not in a row)", async () => {
    stubQuestions();
    renderScreen();
    await ready();
    expect(screen.getByRole("radiogroup").getAttribute("aria-labelledby")).toBeTruthy();
    expect(screen.getByText("ฉากที่ 1")).toBeTruthy();
    next();
    expect(screen.getByText("ฉากที่ 10")).toBeTruthy();
    expect(screen.queryByText("ฉากที่ 2")).toBeNull();
  });

  it("goes back to the question before, with its answer kept", async () => {
    stubQuestions();
    renderScreen();
    await ready();
    answer(2);
    next();
    fireEvent.click(screen.getByRole("button", { name: "ข้อก่อนหน้า" }));
    expect(screen.getByText("ฉากที่ 1")).toBeTruthy();
    expect(radios()[1]!.checked).toBe(true);
  });

  it("cannot go before the first question", async () => {
    stubQuestions();
    renderScreen();
    await ready();
    expect((screen.getByRole("button", { name: "ข้อก่อนหน้า" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("answers are native radios of one group, so the keyboard works (AC4)", async () => {
    stubQuestions();
    renderScreen();
    await ready();
    const all = radios();
    expect(all).toHaveLength(5);
    expect(new Set(all.map((r) => r.name)).size).toBe(1);
    expect(all.every((r) => r.type === "radio")).toBe(true);
    // The browser moves the arrow keys through the group in document order: 1 (left) .. 5 (right).
    expect(all.map((r) => r.value)).toEqual(["1", "2", "3", "4", "5"]);
    expect(screen.getAllByRole("radiogroup")).toHaveLength(1);
  });
});

describe("QuizScreen: sending is closed until all 36 are answered (AC3)", () => {
  it("is disabled and says how many are left", async () => {
    stubQuestions();
    renderScreen();
    await ready();
    expect(submit().disabled).toBe(true);
    expect(screen.getByText("เหลืออีก 36 ข้อ")).toBeTruthy();
    answer(3);
    expect(screen.getByText("เหลืออีก 35 ข้อ")).toBeTruthy();
  });

  it("opens after the 36th answer", async () => {
    stubQuestions();
    renderScreen();
    await ready();
    for (let i = 0; i < 36; i++) {
      answer(3);
      if (i < 35) next();
    }
    expect(screen.getByText("ตอบแล้ว 36/36")).toBeTruthy();
    expect(submit().disabled).toBe(false);
    expect(screen.queryByText(/เหลืออีก/)).toBeNull();
  });
});

describe("QuizScreen: remembering the answers (AC18)", () => {
  it("keeps the answers and the progress after a reload", async () => {
    stubQuestions();
    renderScreen();
    await ready();
    answer(5);
    next();
    answer(2);
    cleanup();

    renderScreen();
    await ready();
    expect(screen.getByText("ตอบแล้ว 2/36")).toBeTruthy();
    // The reader lands on the first question without an answer, not on the first one.
    expect(screen.getByText("ฉากที่ 19")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "ข้อก่อนหน้า" }));
    expect(radios()[1]!.checked).toBe(true);
  });

  it("saves under the draft key", async () => {
    stubQuestions();
    renderScreen();
    await ready();
    answer(4);
    expect(JSON.parse(localStorage.getItem(DRAFT_STORAGE_KEY) ?? "null")).toEqual({
      version: 2,
      answers: { "1": 4 },
    });
  });

  it("does not apply the saved progress of the old 24-question quiz (CONTENT-3)", async () => {
    // What the 24-question version saved: same ids, but 1-5 meant disagree..agree.
    localStorage.setItem(
      "mbti:quiz-draft:v1",
      JSON.stringify({ version: 1, answers: { "1": 5, "10": 2, "19": 4 } }),
    );
    stubQuestions();
    renderScreen();
    await ready();
    expect(screen.getByText("ตอบแล้ว 0/36")).toBeTruthy();
    expect(screen.getByText("ฉากที่ 1")).toBeTruthy();
    expect(radios().some((r) => r.checked)).toBe(false);
  });
});

describe("QuizScreen: a reload in the background fails after the questions came", () => {
  it("keeps the question on screen and the answers, with no error page", async () => {
    stubQuestions();
    const { client } = renderScreen();
    await ready();
    answer(4);
    next();
    answer(2);
    next();

    await failingRefetch(client);

    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("ฉากที่ 19")).toBeTruthy();
    expect(screen.getByText("ตอบแล้ว 2/36")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "ข้อก่อนหน้า" }));
    expect(radios()[1]!.checked).toBe(true);
  });

  it("keeps the answers when localStorage cannot be used (they live only in memory)", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    stubQuestions();
    const { client } = renderScreen();
    await ready();
    answer(5);
    next();
    answer(1);

    await failingRefetch(client);

    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("ตอบแล้ว 2/36")).toBeTruthy();
    expect(screen.getByText("ไพ่ใบที่ 2")).toBeTruthy();
    expect(radios()[0]!.checked).toBe(true);
  });

  it("still lets the reader answer after the failed reload", async () => {
    stubQuestions();
    const { client } = renderScreen();
    await ready();
    await failingRefetch(client);
    answer(3);
    expect(screen.getByText("ตอบแล้ว 1/36")).toBeTruthy();
  });
});

describe("QuizScreen: a draft that cannot be used (AC19)", () => {
  it("opens an empty quiz when the saved text is not JSON, and still takes answers", async () => {
    localStorage.setItem(DRAFT_STORAGE_KEY, "{oops");
    stubQuestions();
    renderScreen();
    await ready();
    expect(screen.getByText("ตอบแล้ว 0/36")).toBeTruthy();
    answer(3);
    expect(screen.getByText("ตอบแล้ว 1/36")).toBeTruthy();
  });

  it("drops an answer whose id is not a question now and keeps the others", async () => {
    localStorage.setItem(
      DRAFT_STORAGE_KEY,
      JSON.stringify({ version: 2, answers: { "1": 3, "999": 4, "2": 9 } }),
    );
    stubQuestions();
    renderScreen();
    await ready();
    expect(screen.getByText("ตอบแล้ว 1/36")).toBeTruthy();
  });

  it("still works when localStorage throws on every use", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    stubQuestions();
    renderScreen();
    await ready();
    answer(5);
    expect(screen.getByText("ตอบแล้ว 1/36")).toBeTruthy();
  });
});

describe("QuizScreen: questions that never come (AC2)", () => {
  afterEach(() => vi.useRealTimers());
  const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

  it("shows the same error at 15s, and retry gets the quiz", async () => {
    vi.useFakeTimers();
    fakeTimeoutSignal();
    vi.stubGlobal("fetch", hangingFetch());
    renderScreen();
    await advance(14_999);
    expect(screen.getByRole("status").textContent).toMatch(/กำลังโหลดคำถาม/);
    await advance(1);
    await advance(10);
    expect(screen.getByRole("alert").textContent).toMatch(/โหลดคำถามไม่สำเร็จ/);

    stubQuestions();
    fireEvent.click(screen.getByRole("button", { name: "ลองใหม่" }));
    await advance(10);
    expect(screen.getByRole("radiogroup")).toBeTruthy();
  });
});
