// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { guestTokenKey } from "@/features/assessment/hooks/guest-token-storage";
import { REVEAL_TIMING } from "@/features/assessment/hooks/reveal-phase";
import { issueRevealTicket, takeRevealTicket } from "@/features/assessment/hooks/reveal-ticket";
import { ResultScreen } from "./result-screen";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const FULL = REVEAL_TIMING.full;
const REVEALING_MS = FULL.flashMs + FULL.turnMs;

const RESULT_ID = "7b1f3c0e-5d0a-4c53-9a39-0a3c2b8d1e11";
const PICTURE = "/characters/intj.webp";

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

const stubResult = () => vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(json(result))));

function stubLateResult() {
  let deliver = () => {};
  vi.stubGlobal(
    "fetch",
    vi.fn(() => new Promise<Response>((resolve) => (deliver = () => resolve(json(result))))),
  );
  return () => deliver();
}

function renderScreen(strict = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (
    <QueryClientProvider client={client}>
      <ResultScreen resultId={RESULT_ID} />
    </QueryClientProvider>
  );
  return render(strict ? <StrictMode>{tree}</StrictMode> : tree);
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

const flipButton = () => screen.queryByRole("button", { name: "แตะเพื่อพลิกไพ่" });
const typeHeading = () => screen.queryByRole("heading", { level: 1 });
const phase = (container: HTMLElement) =>
  container.querySelector("[data-reveal]")?.getAttribute("data-reveal");
const house = (container: HTMLElement) =>
  container.querySelector("[data-house]")?.getAttribute("data-house") ?? null;
const picture = (container: HTMLElement) =>
  container.querySelector(`img[src="${PICTURE}"]`) as HTMLImageElement;

function reduceMotion() {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({ matches: query.includes("reduce"), media: query }),
  });
}

async function readyCard(strict = false) {
  stubResult();
  const view = renderScreen(strict);
  await advance(0);
  fireEvent.load(picture(view.container));
  await advance(FULL.minWaitMs);
  return view;
}

/** The tap, then the whole build-up: everything goes dark. */
async function toHush() {
  fireEvent.click(flipButton() as HTMLElement);
  await advance(FULL.buildUpMs);
}

/** The tap, the build-up and the hush: the burst, and the card starts to turn. */
async function flip() {
  await toHush();
  await advance(FULL.hushMs);
}

const buildUp = () => screen.queryByTestId("build-up");
const flash = () => screen.queryByTestId("flash");
const hush = () => screen.queryByTestId("hush");
const confetti = () => screen.queryByTestId("confetti");
const card = (container: HTMLElement) => container.querySelector("[data-reveal]") as HTMLElement;

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  localStorage.setItem(guestTokenKey(RESULT_ID), "0c2a2b74-6bd6-4c0e-a4a2-6f2e4d3b9d10");
  issueRevealTicket(RESULT_ID);
});
afterEach(() => {
  cleanup();
  takeRevealTicket(RESULT_ID);
  delete (window as { matchMedia?: unknown }).matchMedia;
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("F1-3 AC12: the card lies face down until it is ready", () => {
  it("shows nothing of the result before the flip: no type, no house colour, no axes", async () => {
    const { container } = await readyCard();
    expect(flipButton()).toBeTruthy();
    expect(typeHeading()).toBeNull();
    expect(screen.queryByRole("img", { name: /ตัวละคร|รูปสำรอง/ })).toBeNull();
    expect(house(container)).toBeNull();
    expect(screen.queryByText("E 30%")).toBeNull();
    expect(screen.queryByText("คู่ทอง")).toBeNull();
  });

  it("stays face down for the minimum wait even when the result and picture come at once", async () => {
    stubResult();
    const { container } = renderScreen();
    await advance(0);
    fireEvent.load(picture(container));
    await advance(FULL.minWaitMs - 1);
    expect(flipButton()).toBeNull();
    await advance(1);
    expect(flipButton()).toBeTruthy();
  });

  it("waits for the picture, then gives the focus to the card", async () => {
    stubResult();
    const { container } = renderScreen();
    await advance(FULL.minWaitMs + 500);
    expect(flipButton()).toBeNull();
    fireEvent.load(picture(container));
    await advance(0);
    expect(document.activeElement).toBe(flipButton());
  });

  it("gives up on the picture 3s after the result came, and turns with the stand-in", async () => {
    const deliver = stubLateResult();
    const { container } = renderScreen();
    await advance(1000);
    deliver();
    await advance(2999);
    expect(flipButton()).toBeNull();
    await advance(1);
    await flip();
    expect(typeHeading()?.textContent).toBe("INTJ");
    expect(screen.getByRole("img", { name: /รูปสำรอง/ })).toBeTruthy();
    expect(phase(container)).toBe("revealing");
  });

  it("works the same under StrictMode (effects run twice)", async () => {
    await readyCard(true);
    expect(flipButton()).toBeTruthy();
    await flip();
    expect(typeHeading()?.textContent).toBe("INTJ");
  });
});

describe("F1-3 AC12/AC13: the flip", () => {
  it("one tap turns the card, splashes the house colour and moves the focus to the card", async () => {
    const { container } = await readyCard();
    await flip();
    expect(phase(container)).toBe("revealing");
    expect(typeHeading()?.textContent).toBe("INTJ");
    expect(house(container)).toBe("Foxwit");
    expect(typeHeading()?.closest("[tabindex='-1']")).toBe(document.activeElement);
    expect(screen.getByText("E 30%")).toBeTruthy();
  });

  it("flashes and turns, then celebrates with confetti, then is done", async () => {
    const { container } = await readyCard();
    await flip();
    await advance(REVEALING_MS - 1);
    expect(phase(container)).toBe("revealing");
    await advance(1);
    expect(phase(container)).toBe("celebrating");
    expect(confetti()).toBeTruthy();
    await advance(FULL.celebrateMs);
    expect(phase(container)).toBe("done");
    expect(confetti()).toBeNull();
  });

  it.each([
    ["a tap", (card: Element) => fireEvent.click(card)],
    ["Escape", () => fireEvent.keyDown(document.activeElement as Element, { key: "Escape" })],
    ["Enter", () => fireEvent.keyDown(document.activeElement as Element, { key: "Enter" })],
    ["Space", () => fireEvent.keyDown(document.activeElement as Element, { key: " " })],
  ])("skips to the end on %s while it turns", async (_name, skip) => {
    const { container } = await readyCard();
    await flip();
    skip(container.querySelector("[data-reveal]") as Element);
    expect(phase(container)).toBe("done");
    expect(typeHeading()?.textContent).toBe("INTJ");
  });
});

describe("F1-3 AC14: no second reveal", () => {
  it("shows the result at once when the page is opened again (refresh, link, back)", async () => {
    const first = await readyCard();
    first.unmount();
    const { container } = renderScreen();
    await advance(0);
    expect(typeHeading()?.textContent).toBe("INTJ");
    expect(flipButton()).toBeNull();
    expect(house(container)).toBe("Foxwit");
  });
});

describe("F1-3 AC15: reduced motion", () => {
  it("fades in for 200ms, with no confetti", async () => {
    reduceMotion();
    const { container } = await readyCard();
    fireEvent.click(flipButton() as HTMLElement);
    expect(confetti()).toBeNull();
    await advance(199);
    expect(phase(container)).toBe("revealing");
    await advance(1);
    expect(confetti()).toBeNull();
    await advance(0);
    expect(phase(container)).toBe("done");
  });
});

describe("F1-3: a result that does not load during the reveal", () => {
  it("shows the same error as before, and a retry that works still plays the reveal", async () => {
    const outcomes = [
      () => Promise.resolve(json({ error: {} }, 500)),
      () => Promise.resolve(json(result)),
    ];
    vi.stubGlobal("fetch", vi.fn(() => (outcomes.shift() as () => Promise<Response>)()));
    const { container } = renderScreen();
    await advance(0);
    expect(screen.getByRole("alert").textContent).toMatch(/โหลดผลไม่สำเร็จ/);
    fireEvent.click(screen.getByRole("button", { name: "ลองใหม่" }));
    await advance(0);
    fireEvent.load(picture(container));
    await advance(FULL.minWaitMs);
    expect(typeHeading()).toBeNull();
    await flip();
    expect(typeHeading()?.textContent).toBe("INTJ");
  });
});

describe("F1-3b: the build-up, the flash, the house colour", () => {
  it("a tap starts a build-up before the turn: still no name, house, axes or flash", async () => {
    const { container } = await readyCard();
    fireEvent.click(flipButton() as HTMLElement);
    expect(phase(container)).toBe("charging");
    expect(buildUp()).toBeTruthy();
    await advance(FULL.buildUpMs - 1);
    expect(phase(container)).toBe("charging");
    expect(typeHeading()).toBeNull();
    expect(house(container)).toBeNull();
    expect(screen.queryByText("E 30%")).toBeNull();
    expect(flash()).toBeNull();
  });

  it("the house colour arrives with the flash, and the build-up is gone", async () => {
    const { container } = await readyCard();
    await toHush();
    expect(house(container)).toBeNull();
    await advance(FULL.hushMs);
    expect(house(container)).toBe("Foxwit");
    expect(flash()).toBeTruthy();
    expect(buildUp()).toBeNull();
  });

  it("flashes exactly once in a whole reveal", async () => {
    const { container } = await readyCard();
    const seen = new Set<Element>();
    fireEvent.click(flipButton() as HTMLElement);
    for (let ms = 0; ms <= 9000; ms += 50) {
      for (const node of screen.queryAllByTestId("flash")) seen.add(node);
      await advance(50);
    }
    expect(phase(container)).toBe("done");
    expect(seen.size).toBe(1);
    expect(flash()).toBeNull();
  });

  it("keeps the keys on the card and lets a tap pass the card back during the build-up", async () => {
    const { container } = await readyCard();
    const back = flipButton() as HTMLElement;
    fireEvent.click(back);
    expect(phase(container)).toBe("charging");
    expect(card(container).contains(document.activeElement)).toBe(true);
    // A disabled button swallows a real tap; an inert one lets it reach the card.
    expect(back.hasAttribute("inert")).toBe(true);
  });

  it.each([
    ["a tap", (el: Element) => fireEvent.click(el)],
    ["Escape", () => fireEvent.keyDown(document.activeElement as Element, { key: "Escape" })],
    ["Enter", () => fireEvent.keyDown(document.activeElement as Element, { key: "Enter" })],
    ["Space", () => fireEvent.keyDown(document.activeElement as Element, { key: " " })],
  ])("skips to the card and the house colour on %s during the build-up", async (_name, skip) => {
    const { container } = await readyCard();
    fireEvent.click(flipButton() as HTMLElement);
    await advance(FULL.buildUpMs / 2);
    expect(phase(container)).toBe("charging");
    skip(card(container));
    expect(phase(container)).toBe("done");
    // The result card gets the focus, as after a full turn: a screen reader lands on it.
    expect(typeHeading()?.closest("[tabindex='-1']")).toBe(document.activeElement);
    expect(typeHeading()?.textContent).toBe("INTJ");
    expect(house(container)).toBe("Foxwit");
    expect(buildUp()).toBeNull();
    expect(flash()).toBeNull();
    await advance(5000);
    expect(phase(container)).toBe("done");
    expect(flash()).toBeNull();
  });

  it("has no build-up and no flash with reduced motion", async () => {
    reduceMotion();
    const { container } = await readyCard();
    fireEvent.click(flipButton() as HTMLElement);
    for (let ms = 0; ms <= 400; ms += 10) {
      expect(phase(container)).not.toBe("charging");
      expect(buildUp()).toBeNull();
      expect(flash()).toBeNull();
      await advance(10);
    }
    expect(phase(container)).toBe("done");
  });
});

describe("F1-3c: the splash, the stamped name, the buzz", () => {
  const splash = () => screen.queryByTestId("splash");
  const heading = () => screen.getByRole("heading", { level: 1, name: "INTJ" });
  const letters = () => [...heading().querySelectorAll<HTMLElement>("[data-letter]")];
  const nameState = () => heading().getAttribute("data-name");

  function stubVibrate(impl: () => boolean = () => true) {
    const vibrate = vi.fn(impl);
    Object.defineProperty(navigator, "vibrate", { configurable: true, value: vibrate });
    return vibrate;
  }
  afterEach(() => {
    delete (navigator as { vibrate?: unknown }).vibrate;
  });

  async function celebrate() {
    await flip();
    await advance(REVEALING_MS);
  }

  it("the house colour spreads from the centre at the flash, instead of switching the page at once", async () => {
    const { container } = await readyCard();
    await toHush();
    expect(splash()).toBeNull();
    await advance(FULL.hushMs);
    const page = splash()?.parentElement as HTMLElement;
    expect(page.getAttribute("data-house")).toBe("Foxwit");
    // The page itself stays on the night colour; only the growing circle carries the house colour.
    expect(page.className).toContain("bg-base-100!");
    // The card hides almost the whole page, so one wave of the colour also crosses in front of it.
    expect(screen.queryAllByTestId("wave")).toHaveLength(1);
    await advance(REVEALING_MS);
    expect(splash()).toBeTruthy();
    await advance(FULL.celebrateMs);
    expect(phase(container)).toBe("done");
    expect(splash()).toBeNull();
    expect(page.className).not.toContain("bg-base-100!");
  });

  it("holds the name back while the card turns, then stamps it letter by letter", async () => {
    await readyCard();
    await flip();
    expect(nameState()).toBe("hidden");
    await advance(REVEALING_MS);
    expect(nameState()).toBe("stamping");
    expect(letters().map((l) => l.textContent)).toEqual(["I", "N", "T", "J"]);
    expect(letters().map((l) => l.style.animationDelay)).toEqual(
      [0, 1, 2, 3].map((i) => `calc(var(--reveal-stamp-delay) + var(--reveal-stamp-step) * ${i})`),
    );
    await advance(FULL.celebrateMs);
    expect(nameState()).toBe("shown");
    expect(heading().textContent).toBe("INTJ");
  });

  it("is read once, as one word, and keeps the same letters in every state", async () => {
    await readyCard();
    await flip();
    const shapes: string[] = [];
    for (const wait of [0, REVEALING_MS, FULL.celebrateMs]) {
      await advance(wait);
      expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
      expect(heading().getAttribute("aria-label")).toBe("INTJ");
      expect([...heading().children].every((c) => c.getAttribute("aria-hidden") === "true")).toBe(true);
      shapes.push(`${heading().children.length}:${heading().textContent}`);
    }
    // Same boxes from hidden to shown: the space of the name is there before it lands.
    expect(shapes).toEqual(["4:INTJ", "4:INTJ", "4:INTJ"]);
  });

  // Split into letters, the font no longer kerns them: T-J and F-J are its only two such pairs
  // among the 16 types (measured in Chrome), so the plain word's place is kept by hand.
  it("keeps the J as close to its T as in the plain word", async () => {
    await readyCard();
    await flip();
    expect(letters().map((l) => l.classList.contains("-ml-[0.06em]"))).toEqual([false, false, false, true]);
  });

  it.each([
    ["while the card turns", 0],
    ["while the name is stamped", REVEALING_MS + 100],
  ])("a skip %s shows the whole name at once", async (_when, wait) => {
    const { container } = await readyCard();
    await flip();
    await advance(wait);
    fireEvent.click(card(container));
    expect(phase(container)).toBe("done");
    expect(nameState()).toBe("shown");
    expect(heading().textContent).toBe("INTJ");
    expect(splash()).toBeNull();
    expect(confetti()).toBeNull();
    expect(house(container)).toBe("Foxwit");
  });

  it("buzzes once, at the flash", async () => {
    const vibrate = stubVibrate();
    await readyCard();
    await toHush();
    await advance(FULL.hushMs - 1);
    expect(vibrate).not.toHaveBeenCalled();
    await advance(1);
    expect(vibrate.mock.calls).toEqual([[40]]);
    await advance(9000);
    expect(vibrate).toHaveBeenCalledTimes(1);
  });

  it("does not buzz when the player skips before the flash", async () => {
    const vibrate = stubVibrate();
    const { container } = await readyCard();
    fireEvent.click(flipButton() as HTMLElement);
    await advance(FULL.buildUpMs / 2);
    fireEvent.click(card(container));
    await advance(5000);
    expect(vibrate).not.toHaveBeenCalled();
  });

  it.each([
    ["there is no navigator.vibrate", () => {}],
    ["navigator.vibrate throws", () => void stubVibrate(() => { throw new Error("blocked"); })],
  ])("reveals all the same when %s", async (_why, arrange) => {
    arrange();
    const { container } = await readyCard();
    await celebrate();
    expect(phase(container)).toBe("celebrating");
  });

  it("with reduced motion: no splash, no stamp, no buzz", async () => {
    reduceMotion();
    const vibrate = stubVibrate();
    const { container } = await readyCard();
    fireEvent.click(flipButton() as HTMLElement);
    for (let ms = 0; ms <= 400; ms += 10) {
      expect(nameState()).toBe("shown");
      expect(splash()).toBeNull();
      expect(screen.queryByTestId("wave")).toBeNull();
      await advance(10);
    }
    expect(phase(container)).toBe("done");
    expect(vibrate).not.toHaveBeenCalled();
  });
});

describe("F1-3d: the bigger reveal (AC23, AC25, AC26, Must never)", () => {
  const heading = () => screen.getByRole("heading", { level: 1, name: "INTJ" });
  const houseLabel = () => screen.getByText("บ้าน Foxwit");
  const tagline = () => screen.getByText(result.character.tagline);
  const shake = (container: HTMLElement) => container.querySelector('[class*="reveal-quake"]');
  const slam = (container: HTMLElement) => container.querySelector('[class*="reveal-slam"]');
  const afterglow = () => screen.queryByTestId("afterglow");

  /** Every 100ms from the tap to past the end: all the beats of the show fall on a tenth. */
  async function watch(container: HTMLElement, see: (ms: number) => void, until = 9000) {
    fireEvent.click(flipButton() as HTMLElement);
    for (let ms = 0; ms <= until; ms += 100) {
      see(ms);
      await advance(100);
    }
    expect(phase(container)).toBe("done");
  }

  it("goes charge, hush, burst at 2.6s, lands at 3.7s, and stops 8s after the tap", async () => {
    const { container } = await readyCard();
    const from: Record<string, number> = {};
    await watch(container, (ms) => {
      from[phase(container) as string] ??= ms;
    });
    expect(from).toEqual({ charging: 0, hushed: 2200, revealing: 2600, celebrating: 3700, done: 8000 });
  });

  it("goes dark before the burst, and nothing carries a house colour until the burst", async () => {
    const { container } = await readyCard();
    let dark = 0;
    let coloured = -1;
    await watch(container, (ms) => {
      if (hush()) dark += 1;
      // `var(--color-house,fallback)` (the picture frame) is night colour until data-house is set.
      const painted = '[class*="color-house"]:not([class*="var(--color-house,"])';
      const colour = house(container) !== null || container.querySelector(painted) !== null;
      if (colour && coloured < 0) coloured = ms;
    });
    expect(dark).toBe(FULL.hushMs / 100);
    expect(coloured).toBe(2600);
  });

  it("shakes at the burst and again as the card lands", async () => {
    const { container } = await readyCard();
    await toHush();
    expect(shake(container)).toBeNull();
    await advance(FULL.hushMs);
    expect(shake(container)).toBeTruthy();
    expect(slam(container)).toBeNull();
    await advance(REVEALING_MS);
    expect(slam(container)).toBeTruthy();
    await advance(FULL.celebrateMs);
    expect(shake(container)).toBeNull();
    expect(slam(container)).toBeNull();
  });

  it("brings the house and tagline in after the name has been stamped", async () => {
    await readyCard();
    await flip();
    for (const line of [houseLabel(), tagline()]) expect(line.className).toContain("opacity-0");
    await advance(REVEALING_MS);
    for (const line of [houseLabel(), tagline()]) expect(line.className).toContain("reveal-follow");
    await advance(FULL.celebrateMs);
    for (const line of [houseLabel(), tagline()]) expect(line.className).not.toMatch(/opacity-0|reveal-follow/);
  });

  it("celebrates with one round of confetti that never blocks a tap", async () => {
    const { container } = await readyCard();
    const rounds = new Set<Element>();
    await watch(container, () => {
      const round = confetti();
      if (round) {
        rounds.add(round);
        expect(round.className).toContain("pointer-events-none");
      }
    });
    expect(rounds.size).toBe(1);
    expect(confetti()).toBeNull();
  });

  it("leaves a still glow and burst behind the card once it has stopped", async () => {
    await readyCard();
    await flip();
    await advance(REVEALING_MS);
    await advance(FULL.celebrateMs);
    expect(afterglow()).toBeTruthy();
    expect(afterglow()?.innerHTML).not.toContain("animate-");
    cleanup();
    renderScreen();
    await advance(0);
    expect(afterglow()).toBeNull();
  });

  const inputs: [string, (el: Element) => void][] = [
    ["a tap", (el) => fireEvent.click(el)],
    ["Escape", () => fireEvent.keyDown(document.activeElement as Element, { key: "Escape" })],
    ["Enter", () => fireEvent.keyDown(document.activeElement as Element, { key: "Enter" })],
    ["Space", () => fireEvent.keyDown(document.activeElement as Element, { key: " " })],
  ];
  const beats: [string, () => Promise<void>][] = [
    ["in the hush", toHush],
    [
      "in the celebration",
      async () => {
        await flip();
        await advance(REVEALING_MS);
        await advance(1000);
      },
    ],
  ];

  describe.each(beats)("a skip %s", (_beat, goThere) => {
    it.each(inputs)("on %s shows the whole result at once, and it stays", async (_name, skip) => {
      const { container } = await readyCard();
      await goThere();
      skip(card(container));
      for (const wait of [0, 9000]) {
        await advance(wait);
        expect(phase(container)).toBe("done");
        expect(heading().getAttribute("data-name")).toBe("shown");
        expect(heading().textContent).toBe("INTJ");
        expect(houseLabel().className).not.toContain("opacity-0");
        expect(tagline().className).not.toContain("opacity-0");
        expect(house(container)).toBe("Foxwit");
        expect(confetti()).toBeNull();
        expect(hush()).toBeNull();
      }
      expect(typeHeading()?.closest("[tabindex='-1']")).toBe(document.activeElement);
    });
  });

  it("with reduced motion: no charge, hush, flash, shake, spin or confetti at any moment", async () => {
    reduceMotion();
    const { container } = await readyCard();
    await watch(
      container,
      () => {
        expect(["charging", "hushed"]).not.toContain(phase(container));
        for (const part of [buildUp(), hush(), flash(), confetti(), shake(container), slam(container)]) {
          expect(part).toBeNull();
        }
        expect(container.querySelector('[class*="reveal-card"]')).toBeNull();
      },
      600,
    );
  });
});

describe("F1-3d: the skip button (approved after AC25; docs/design/reveal-r1.html)", () => {
  const skipButton = () => screen.queryByRole("button", { name: "ข้าม ›" });
  const beats: [string, () => Promise<void>][] = [
    ["charging", async () => void fireEvent.click(flipButton() as HTMLElement)],
    ["hushed", toHush],
    ["revealing", flip],
    [
      "celebrating",
      async () => {
        await flip();
        await advance(REVEALING_MS);
      },
    ],
  ];

  /** A real browser gives a button the focus when it is pressed; fireEvent does not. */
  function press(button: HTMLElement) {
    act(() => button.focus());
    fireEvent.click(button);
  }

  function expectWholeResult(container: HTMLElement) {
    expect(phase(container)).toBe("done");
    const heading = screen.getByRole("heading", { level: 1, name: "INTJ" });
    expect(heading.getAttribute("data-name")).toBe("shown");
    expect(screen.getByText("บ้าน Foxwit").className).not.toContain("opacity-0");
    expect(screen.getByText(result.character.tagline).className).not.toContain("opacity-0");
    expect(house(container)).toBe("Foxwit");
    expect(screen.queryByTestId("confetti")).toBeNull();
    expect(heading.closest("[tabindex='-1']")).toBe(document.activeElement);
    expect(skipButton()).toBeNull();
  }

  it("is not there before the tap", async () => {
    await readyCard();
    expect(skipButton()).toBeNull();
  });

  it.each(beats)("is there while %s, and pressing it shows the whole result for good", async (name, goThere) => {
    const { container } = await readyCard();
    await goThere();
    expect(phase(container)).toBe(name);
    press(skipButton() as HTMLElement);
    expectWholeResult(container);
    await advance(9000);
    expectWholeResult(container);
  });

  it.each(["Enter", " ", "Escape"])("skips on the key %j while the focus is on it", async (key) => {
    const { container } = await readyCard();
    await toHush();
    const button = skipButton() as HTMLElement;
    act(() => button.focus());
    fireEvent.keyDown(button, { key });
    expectWholeResult(container);
  });

  it("gives a target of at least 44px", async () => {
    await readyCard();
    await toHush();
    // jsdom has no layout: the shared Button's size classes stand for 48px high and 44px wide.
    expect(skipButton()?.className).toContain("min-h-12");
    expect(skipButton()?.className).toContain("min-w-11");
  });

  it("goes away by itself when the show ends", async () => {
    const { container } = await readyCard();
    await flip();
    await advance(REVEALING_MS);
    await advance(FULL.celebrateMs);
    expect(phase(container)).toBe("done");
    expect(skipButton()).toBeNull();
  });

  it("is not there with reduced motion (no show to skip) or when the page is opened again", async () => {
    reduceMotion();
    const first = await readyCard();
    fireEvent.click(flipButton() as HTMLElement);
    for (let ms = 0; ms <= 400; ms += 10) {
      expect(skipButton()).toBeNull();
      await advance(10);
    }
    first.unmount();
    renderScreen();
    await advance(0);
    expect(skipButton()).toBeNull();
  });
});

describe("AC25: a double tap on the card does not skip the show it started", () => {
  /** The tap that flips, then a second one on the card. */
  async function secondTap(after: number, detail: number) {
    const view = await readyCard();
    fireEvent.click(flipButton() as HTMLElement);
    await advance(after);
    fireEvent.click(card(view.container), { detail });
    return view;
  }

  // iOS Safari counts every tap as the first one (WebKit bug 298652).
  it.each([150, 399])("a tap %ims after the flip does not skip, whatever it counts", async (after) => {
    const { container } = await secondTap(after, 1);
    expect(phase(container)).toBe("charging");
  });

  // A mouse double click may be slower than 400ms; the browser still counts it as one.
  it("the second half of a slow double click does not skip", async () => {
    const { container } = await secondTap(450, 2);
    expect(phase(container)).toBe("charging");
  });

  it("one tap from 400ms on skips", async () => {
    const { container } = await secondTap(400, 1);
    expect(phase(container)).toBe("done");
  });

  it.each([1, 2])("the skip button works at once, also as press number %i", async (detail) => {
    const { container } = await readyCard();
    fireEvent.click(flipButton() as HTMLElement);
    fireEvent.click(screen.getByRole("button", { name: "ข้าม ›" }), { detail });
    expect(phase(container)).toBe("done");
  });
});

describe("AC25: the skip keys with the focus outside the card", () => {
  it.each(["Enter", " ", "Escape"])("skips on the key %j after the focus left the card", async (key) => {
    const { container } = await readyCard();
    fireEvent.click(flipButton() as HTMLElement);
    act(() => (document.activeElement as HTMLElement).blur());
    expect(document.activeElement).toBe(document.body);
    // false: the key is taken, so it does not also scroll the page.
    expect(fireEvent.keyDown(document.body, { key })).toBe(false);
    expect(phase(container)).toBe("done");
    expect(typeHeading()?.closest("[tabindex='-1']")).toBe(document.activeElement);
  });

  it("leaves the keys alone before the show and after it", async () => {
    await readyCard();
    expect(fireEvent.keyDown(document.body, { key: " " })).toBe(true);
    await flip();
    await advance(REVEALING_MS);
    await advance(FULL.celebrateMs);
    expect(screen.queryByRole("button", { name: "ข้าม ›" })).toBeNull();
    expect(fireEvent.keyDown(document.body, { key: " " })).toBe(true);
  });
});
