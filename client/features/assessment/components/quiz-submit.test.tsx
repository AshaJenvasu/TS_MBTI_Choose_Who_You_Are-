// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTimeoutSignal, hangingFetch } from "@/features/assessment/api/testing/hanging-request";
import { DRAFT_STORAGE_KEY } from "@/features/assessment/schemas/draft-answers.schema";
import { guestTokenKey } from "@/shared/utils/guest-token-storage";
import { latestResult } from "@/shared/utils/latest-result-storage";
import { takeRevealTicket } from "@/features/assessment/hooks/reveal-ticket";
import { QuizScreen } from "./quiz-screen";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const RESULT_ID = "7b1f3c0e-5d0a-4c53-9a39-0a3c2b8d1e11";
const TOKEN = "0c2a2b74-6bd6-4c0e-a4a2-6f2e4d3b9d10";
const questions = Array.from({ length: 36 }, (_, i) => ({
  id: i + 1,
  scene: `ฉากที่ ${i + 1}`,
  left: `ซ้ายข้อ ${i + 1}`,
  right: `ขวาข้อ ${i + 1}`,
}));

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

type Submit = () => Promise<Response>;

/** GET /api/questions answers at once; POST /api/test/submit is whatever the test says. */
function stubApi(submit: Submit) {
  const submitCalls: RequestInit[] = [];
  const fake = vi.fn((url: string, init?: RequestInit) => {
    if (url === "/api/questions") return Promise.resolve(json({ questions }));
    if (url === "/api/test/submit") {
      submitCalls.push(init ?? {});
      return submit();
    }
    return Promise.reject(new Error(`unexpected ${url}`));
  });
  vi.stubGlobal("fetch", fake);
  return { fake, submitCalls };
}

const created = () => json({ resultId: RESULT_ID, guestToken: TOKEN, mbtiType: "INTJ" }, 201);

const radios = () => screen.getAllByRole("radio") as HTMLInputElement[];
const submitButton = () => screen.getByRole("button", { name: "ส่งคำตอบ" }) as HTMLButtonElement;

async function answerAll() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <QuizScreen />
    </QueryClientProvider>,
  );
  await screen.findByRole("radiogroup");
  for (let i = 0; i < 36; i++) {
    fireEvent.click(radios()[i % 5]!);
    if (i < 35) fireEvent.click(screen.getByRole("button", { name: "ข้อถัดไป" }));
  }
  expect(submitButton().disabled).toBe(false);
}

beforeEach(() => {
  localStorage.clear();
  push.mockClear();
  takeRevealTicket(RESULT_ID);
});
afterEach(() => {
  cleanup();
  latestResult.forgetSession();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("F1-2 AC6: a successful send", () => {
  it("posts every answer by question id, keeps the token for this result and goes to the result page", async () => {
    const { submitCalls } = stubApi(() => Promise.resolve(created()));
    await answerAll();
    fireEvent.click(submitButton());
    await waitFor(() => expect(push).toHaveBeenCalledWith(`/result/${RESULT_ID}`));

    expect(submitCalls).toHaveLength(1);
    const body = JSON.parse(submitCalls[0]?.body as string) as {
      answers: { questionId: number; value: number }[];
    };
    expect(body.answers).toHaveLength(36);
    expect(new Set(body.answers.map((a) => a.questionId)).size).toBe(36);
    expect(body.answers.every((a) => a.value >= 1 && a.value <= 5)).toBe(true);
    expect(localStorage.getItem(guestTokenKey(RESULT_ID))).toBe(TOKEN);
  });

  it("does not put the token in the page address", async () => {
    stubApi(() => Promise.resolve(created()));
    await answerAll();
    fireEvent.click(submitButton());
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(String(push.mock.calls[0]?.[0])).not.toContain(TOKEN);
  });

  it("keeps no token when the server gives none (a signed-in user), and still goes on", async () => {
    stubApi(() => Promise.resolve(json({ resultId: RESULT_ID, guestToken: null }, 201)));
    await answerAll();
    fireEvent.click(submitButton());
    await waitFor(() => expect(push).toHaveBeenCalledWith(`/result/${RESULT_ID}`));
    expect(localStorage.getItem(guestTokenKey(RESULT_ID))).toBeNull();
  });
});

describe("F1-3 AC12: the reveal plays after a send that worked, and only then", () => {
  it("gives the result page one reveal for this result", async () => {
    stubApi(() => Promise.resolve(created()));
    await answerAll();
    fireEvent.click(submitButton());
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(takeRevealTicket(RESULT_ID)).toBe(true);
    expect(takeRevealTicket(RESULT_ID)).toBe(false);
  });

  it("gives none when the send failed", async () => {
    stubApi(() => Promise.resolve(json({ error: {} }, 500)));
    await answerAll();
    fireEvent.click(submitButton());
    await screen.findByRole("alert");
    expect(takeRevealTicket(RESULT_ID)).toBe(false);
  });
});

describe("F1-2 AC20: the saved draft", () => {
  it("is cleared after a successful send", async () => {
    stubApi(() => Promise.resolve(created()));
    await answerAll();
    expect(localStorage.getItem(DRAFT_STORAGE_KEY)).not.toBeNull();
    fireEvent.click(submitButton());
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(localStorage.getItem(DRAFT_STORAGE_KEY)).toBeNull();
  });

  it("is kept after a failed send", async () => {
    stubApi(() => Promise.resolve(json({ error: {} }, 500)));
    await answerAll();
    fireEvent.click(submitButton());
    await screen.findByRole("alert");
    expect(localStorage.getItem(DRAFT_STORAGE_KEY)).not.toBeNull();
    expect(push).not.toHaveBeenCalled();
  });
});

describe("F1-2 AC7: pressing again while it is sending", () => {
  it("makes one request, and the button is busy and does nothing", async () => {
    let finish: (r: Response) => void = () => {};
    const { submitCalls } = stubApi(() => new Promise<Response>((resolve) => (finish = resolve)));
    await answerAll();
    const button = submitButton();
    fireEvent.click(button);
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(submitButton().getAttribute("aria-busy")).toBe("true"));
    fireEvent.click(submitButton());
    expect(submitCalls).toHaveLength(1);
    await act(async () => finish(created()));
    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
    expect(submitCalls).toHaveLength(1);
  });
});

describe("while the answers are on their way", () => {
  const back = () => screen.getByRole("button", { name: "ข้อก่อนหน้า" }) as HTMLButtonElement;
  const next = () => screen.getByRole("button", { name: "ข้อถัดไป" }) as HTMLButtonElement;
  const card = () => screen.getByRole("heading", { level: 2 }).textContent;
  const draft = () => localStorage.getItem(DRAFT_STORAGE_KEY);
  const unchecked = () => radios().find((radio) => !radio.checked)!;
  // A click as the reader makes it: none happens on a disabled control. fireEvent.click would
  // still tick a disabled radio in jsdom.
  const press = (element: HTMLElement) => act(() => element.click());

  /** One card back from the last, so that both arrows have somewhere to go. */
  async function beforeLastCard() {
    await answerAll();
    fireEvent.click(back());
    expect(next().disabled).toBe(false);
  }

  /** A send that waits until the test answers it. */
  async function sendAndWait() {
    let finish: (r: Response) => void = () => {};
    stubApi(() => new Promise<Response>((resolve) => (finish = resolve)));
    await beforeLastCard();
    fireEvent.click(submitButton());
    await waitFor(() => expect(submitButton().getAttribute("aria-busy")).toBe("true"));
    return (response: Response) => act(async () => finish(response));
  }

  it("no answer can be changed and no other card opened", async () => {
    await sendAndWait();
    const before = { card: card(), draft: draft() };

    expect(radios().every((radio) => radio.disabled)).toBe(true);
    expect([back().disabled, next().disabled]).toEqual([true, true]);
    const other = unchecked();
    press(other);
    press(back());
    press(next());

    expect(other.checked).toBe(false);
    expect({ card: card(), draft: draft() }).toEqual(before);
  });

  it("a pick still waiting to move on does not change the card", async () => {
    stubApi(() => new Promise<Response>(() => {}));
    await beforeLastCard();
    const before = card();

    press(unchecked());
    fireEvent.click(submitButton());
    await act(() => new Promise((resolve) => setTimeout(resolve, 450)));

    expect(card()).toBe(before);
  });

  it("after a failed send the answers and the cards are free again", async () => {
    const finish = await sendAndWait();
    await finish(json({ error: {} }, 500));
    await screen.findByRole("alert");

    expect(radios().some((radio) => radio.disabled)).toBe(false);
    expect([back().disabled, next().disabled]).toEqual([false, false]);
    const before = draft();
    const other = unchecked();
    press(other);
    expect(other.checked).toBe(true);
    expect(draft()).not.toBe(before);
  });

  it("stays locked after a success, so the cleared draft does not come back", async () => {
    const finish = await sendAndWait();
    await finish(created());
    await waitFor(() => expect(push).toHaveBeenCalled());

    press(unchecked());

    expect(radios().every((radio) => radio.disabled)).toBe(true);
    expect([back().disabled, next().disabled]).toEqual([true, true]);
    expect(draft()).toBeNull();
  });
});

describe("F1-2 AC8: a failed send", () => {
  it("says so in words, keeps the answers, and does not try again by itself", async () => {
    const { submitCalls } = stubApi(() => Promise.resolve(json({ error: {} }, 500)));
    await answerAll();
    fireEvent.click(submitButton());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/ส่งคำตอบไม่สำเร็จ/);
    expect(screen.getByText("ตอบแล้ว 36/36")).toBeTruthy();
    expect(radios().some((r) => r.checked)).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(submitCalls).toHaveLength(1);
  });

  it.each([
    ["no network", () => Promise.reject(new TypeError("fetch failed"))],
    ["a body of the wrong shape", () => Promise.resolve(json({ resultId: "nope" }, 201))],
  ])("also on %s", async (_name, submit) => {
    stubApi(submit as Submit);
    await answerAll();
    fireEvent.click(submitButton());
    expect((await screen.findByRole("alert")).textContent).toMatch(/ส่งคำตอบไม่สำเร็จ/);
    expect(push).not.toHaveBeenCalled();
  });

  it("sends again on 'ส่งอีกครั้ง' with the same answers, and then goes to the result", async () => {
    const outcomes = [
      () => Promise.resolve(json({ error: {} }, 500)),
      () => Promise.resolve(created()),
    ];
    const { submitCalls } = stubApi(() => (outcomes.shift() as Submit)());
    await answerAll();
    fireEvent.click(submitButton());
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "ส่งอีกครั้ง" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith(`/result/${RESULT_ID}`));
    expect(submitCalls).toHaveLength(2);
    expect(submitCalls[1]?.body).toBe(submitCalls[0]?.body);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("F1-3: pressing 'ส่งอีกครั้ง' keeps the box in view while it sends", () => {
  it("the box stays, says it is sending again, and its button is busy", async () => {
    let finish: (r: Response) => void = () => {};
    const outcomes = [
      () => Promise.resolve(json({ error: {} }, 500)),
      () => new Promise<Response>((resolve) => (finish = resolve)),
    ];
    stubApi(() => (outcomes.shift() as Submit)());
    await answerAll();
    fireEvent.click(submitButton());
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "ส่งอีกครั้ง" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/กำลังส่งคำตอบอีกครั้ง…/));
    expect(screen.getByRole("button", { name: "ส่งอีกครั้ง" }).getAttribute("aria-busy")).toBe("true");
    await act(async () => finish(created()));
    await waitFor(() => expect(push).toHaveBeenCalledWith(`/result/${RESULT_ID}`));
  });
});

describe("F1-2: the error must be in view for a reader who pressed send at the bottom of the page", () => {
  // jsdom has no layout and no scrollIntoView: a stand-in records which element is brought into view.
  function stubScrollIntoView() {
    const scroll = vi.fn();
    Object.defineProperty(Element.prototype, "scrollIntoView", { configurable: true, value: scroll });
    return scroll;
  }
  afterEach(() => {
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });

  it("scrolls the error into view when the send fails, and not before", async () => {
    const scroll = stubScrollIntoView();
    stubApi(() => Promise.resolve(json({ error: {} }, 500)));
    await answerAll();
    expect(scroll).not.toHaveBeenCalled();
    fireEvent.click(submitButton());
    const alert = await screen.findByRole("alert");
    await waitFor(() => expect(scroll).toHaveBeenCalledTimes(1));
    expect((scroll.mock.contexts[0] as Element).contains(alert)).toBe(true);
  });

  it("does it again when the second send fails too", async () => {
    const scroll = stubScrollIntoView();
    stubApi(() => Promise.resolve(json({ error: {} }, 500)));
    await answerAll();
    fireEvent.click(submitButton());
    await screen.findByRole("alert");
    await waitFor(() => expect(scroll).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "ส่งอีกครั้ง" }));
    await waitFor(() => expect(scroll).toHaveBeenCalledTimes(2));
  });

  it("does not scroll when the send works", async () => {
    const scroll = stubScrollIntoView();
    stubApi(() => Promise.resolve(created()));
    await answerAll();
    fireEvent.click(submitButton());
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(scroll).not.toHaveBeenCalled();
  });
});

describe("F1-2 AC8: a send the server never answers", () => {
  afterEach(() => vi.useRealTimers());
  const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

  it("fails at 15s like any other send, keeps the answers, and can be sent again", async () => {
    const hanging = hangingFetch();
    const outcomes: ((url: string, init?: RequestInit) => Promise<Response>)[] = [
      hanging,
      () => Promise.resolve(created()),
    ];
    stubApi(() => Promise.reject(new Error("the sends are answered below")));
    const answering = globalThis.fetch as unknown as (url: string, init?: RequestInit) => Promise<Response>;
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
      url === "/api/test/submit"
        ? (outcomes.shift() as (url: string, init?: RequestInit) => Promise<Response>)(url, init)
        : answering(url, init),
    );
    await answerAll();
    // Only now: the helpers above wait on the real clock.
    vi.useFakeTimers();
    fakeTimeoutSignal();
    fireEvent.click(submitButton());
    await advance(14_999);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(submitButton().getAttribute("aria-busy")).toBe("true");
    await advance(1);
    await advance(10);
    expect(screen.getByRole("alert").textContent).toMatch(/ส่งคำตอบไม่สำเร็จ/);
    expect(screen.getByText("ตอบแล้ว 36/36")).toBeTruthy();
    expect(submitButton().getAttribute("aria-busy")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "ส่งอีกครั้ง" }));
    await advance(10);
    expect(push).toHaveBeenCalledWith(`/result/${RESULT_ID}`);
  });
});

describe("F4-3c: the latest result of this device", () => {
  const LATEST = "mbti:latest-result:v1";

  it("keeps the id of the result, never the token, when a guest sends the answers", async () => {
    stubApi(() => Promise.resolve(created()));
    await answerAll();
    fireEvent.click(submitButton());
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(localStorage.getItem(LATEST)).toBe(RESULT_ID);
  });

  it("keeps the older one when the answer has no guest token", async () => {
    localStorage.setItem(LATEST, "older");
    stubApi(() => Promise.resolve(json({ resultId: RESULT_ID, mbtiType: "INTJ" }, 201)));
    await answerAll();
    fireEvent.click(submitButton());
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(localStorage.getItem(LATEST)).toBe("older");
  });

  it("keeps it in memory when storage is blocked", async () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new Error("blocked");
    });
    stubApi(() => Promise.resolve(created()));
    await answerAll();
    fireEvent.click(submitButton());
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(latestResult.read(null)).toBe(RESULT_ID);
  });
});
