// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render as renderBare, screen } from "@testing-library/react";
import { type ReactNode, StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DoorScreen } from "./door-screen";

const push = vi.fn();
const prefetch = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, prefetch }) }));
const fetchSpy = vi.fn(() => new Promise<Response>(() => {}));

function render(ui: ReactNode) {
  const client = new QueryClient();
  return renderBare(ui, {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
}

const SHOW_MS = 3400;

const openButton = () => screen.getByRole("button", { name: "คลายผนึก" }) as HTMLButtonElement;
const skipButton = () => screen.getByRole("button", { name: "ข้าม" }) as HTMLButtonElement;
const door = () => screen.getByRole("main");
const phase = () => door().getAttribute("data-door");
const flash = () => screen.queryByTestId("flash");
const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));

function reduceMotion() {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({ matches: query.includes("reduce"), media: query }),
  });
}

/** Opened and playing: the starting point of every "while it plays" test. */
function play() {
  render(<DoorScreen />);
  fireEvent.click(openButton());
  expect(phase()).toBe("playing");
}

beforeEach(() => {
  vi.useFakeTimers();
  sessionStorage.clear();
  push.mockClear();
  prefetch.mockClear();
  fetchSpy.mockClear();
  vi.stubGlobal("fetch", fetchSpy);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete (window as { matchMedia?: unknown }).matchMedia;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("F1-4 AC16: through the door to the quiz", () => {
  it("both buttons work at once, and the door waits for the reader", () => {
    render(<DoorScreen />);
    expect(openButton().disabled).toBe(false);
    expect(skipButton().disabled).toBe(false);
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.click(door());
    advance(60_000);
    expect(phase()).toBe("idle");
    expect(push).not.toHaveBeenCalled();
  });

  it.each([
    ["", false],
    [" under StrictMode (effects run twice)", true],
  ])("a press plays for 3.4s, then goes to the quiz exactly once%s", (_name, strict) => {
    render(strict ? <StrictMode><DoorScreen /></StrictMode> : <DoorScreen />);
    fireEvent.click(openButton());
    expect(phase()).toBe("playing");
    advance(SHOW_MS - 1);
    expect(push).not.toHaveBeenCalled();
    advance(1);
    expect(push.mock.calls).toEqual([["/quiz"]]);
    advance(60_000);
    expect(push).toHaveBeenCalledTimes(1);
  });

  it("hides every drawing from a screen reader", () => {
    play();
    const drawings = [...document.querySelectorAll("svg")];
    expect(drawings.length).toBeGreaterThan(0);
    expect(drawings.filter((svg) => !svg.closest('[aria-hidden="true"]'))).toEqual([]);
  });
});

describe("F1-4 AC17: skipping", () => {
  it("the skip button goes straight to the quiz, once, and leaves the show for the next visit", () => {
    const first = render(<DoorScreen />);
    const skip = skipButton();
    fireEvent.click(skip);
    fireEvent.click(skip);
    expect(flash()).toBeNull();
    advance(SHOW_MS);
    expect(push.mock.calls).toEqual([["/quiz"]]);
    first.unmount();
    play();
  });

  it.each([
    ["the skip button", () => fireEvent.click(skipButton())],
    ["Enter", () => fireEvent.keyDown(document.body, { key: "Enter" })],
    ["Space", () => fireEvent.keyDown(document.body, { key: " " })],
    ["Escape", () => fireEvent.keyDown(document.body, { key: "Escape" })],
  ])("%s skips the show while it plays, and goes to the quiz once", (_name, skip) => {
    play();
    advance(100);
    expect(push).not.toHaveBeenCalled();
    skip();
    expect(push.mock.calls).toEqual([["/quiz"]]);
    advance(SHOW_MS);
    expect(push).toHaveBeenCalledTimes(1);
  });

  it("a tap anywhere does not skip in the first 399ms, and does from 400ms on", () => {
    play();
    advance(399);
    fireEvent.click(door(), { detail: 1 });
    expect(phase()).toBe("playing");
    advance(1);
    fireEvent.click(door(), { detail: 1 });
    expect(push.mock.calls).toEqual([["/quiz"]]);
    advance(SHOW_MS);
    expect(push).toHaveBeenCalledTimes(1);
  });

  // iOS Safari gives detail=1 to both taps of a double tap.
  it.each([0, 150, 300])(
    "a second tap %ims after the press, counted as a first one, leaves the show playing to its end",
    (gap) => {
      play();
      advance(gap);
      fireEvent.click(door(), { detail: 1 });
      expect(phase()).toBe("playing");
      expect(push).not.toHaveBeenCalled();
      advance(SHOW_MS - gap);
      expect(push.mock.calls).toEqual([["/quiz"]]);
    },
  );

  it("other keys do not skip", () => {
    play();
    fireEvent.keyDown(document.body, { key: "Tab" });
    fireEvent.keyDown(document.body, { key: "a" });
    expect(phase()).toBe("playing");
  });

  it.each(["Enter", " "])("a held key (%j) that opened the door does not skip the show; a new press does", (key) => {
    play();
    // false: the default is prevented, so a repeat cannot press a focused button either.
    expect(fireEvent.keyDown(document.body, { key, repeat: true })).toBe(false);
    expect(phase()).toBe("playing");
    fireEvent.keyDown(document.body, { key });
    expect(push).toHaveBeenCalledTimes(1);
  });

  it("the second half of a double click does not skip the show it started", () => {
    play();
    advance(400);
    fireEvent.click(door(), { detail: 2 });
    expect(phase()).toBe("playing");
    fireEvent.click(door(), { detail: 1 });
    expect(push).toHaveBeenCalledTimes(1);
  });
});

describe("F1-4: one show per browser session", () => {
  it("the door is still there on the next visit, and a press enters at once", () => {
    const first = render(<DoorScreen />);
    fireEvent.click(openButton());
    advance(SHOW_MS);
    first.unmount();
    push.mockClear();
    render(<DoorScreen />);
    expect(phase()).toBe("idle");
    fireEvent.click(openButton());
    expect(push.mock.calls).toEqual([["/quiz"]]);
    expect(flash()).toBeNull();
  });

  it("plays and enters when the browser blocks sessionStorage", () => {
    vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => {
      throw new Error("blocked");
    });
    play();
    advance(SHOW_MS);
    expect(push.mock.calls).toEqual([["/quiz"]]);
  });
});

describe("F1-4: light and motion", () => {
  it("flashes exactly once in a whole show", () => {
    render(<DoorScreen />);
    expect(flash()).toBeNull();
    fireEvent.click(openButton());
    const seen = new Set<Element>();
    for (let ms = 0; ms <= SHOW_MS + 1000; ms += 50) {
      for (const node of screen.queryAllByTestId("flash")) seen.add(node);
      advance(50);
    }
    expect(seen.size).toBe(1);
    expect(flash()).toBeNull();
  });

  it("with reduced motion a press enters at once, with no show and no flash", () => {
    reduceMotion();
    render(<DoorScreen />);
    fireEvent.click(openButton());
    expect(phase()).toBe("entered");
    expect(flash()).toBeNull();
    expect(push.mock.calls).toEqual([["/quiz"]]);
    advance(SHOW_MS);
    expect(push).toHaveBeenCalledTimes(1);
  });
});

describe("F1-4: the quiz follows the door without a gap", () => {
  it("loads the quiz page and its questions while the door is still up", () => {
    render(<DoorScreen />);
    expect(prefetch).toHaveBeenCalledWith("/quiz");
    expect(fetchSpy).toHaveBeenCalledWith("/api/questions", { signal: expect.any(AbortSignal) });
  });

  it("leaves a plain dark page once the reader is in, with no hall standing still", () => {
    play();
    expect(screen.queryByTestId("hall-arches")).not.toBeNull();
    advance(SHOW_MS);
    expect(phase()).toBe("entered");
    expect(screen.queryByTestId("hall-arches")).toBeNull();
  });
});

describe("F1-4 AC16/AC17: a press before the page is live", () => {
  it.each([
    ["คลายผนึก", openButton],
    ["ข้าม", skipButton],
  ])("%s leads to /quiz by the browser alone, and once live the script takes the press", (_name, button) => {
    render(<DoorScreen />);
    const pressed = button();
    expect(pressed.type).toBe("submit");
    expect(pressed.form?.getAttribute("action")).toBe("/quiz");
    // false: the default is prevented, so the browser does not leave on its own as well.
    expect(fireEvent.click(pressed)).toBe(false);
  });
});
