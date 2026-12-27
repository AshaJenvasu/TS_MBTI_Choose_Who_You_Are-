import { describe, expect, it } from "vitest";
import {
  IMAGE_WAIT_MS,
  nextPhase,
  REVEAL_SHOW,
  REVEAL_TIMING,
  type RevealEvent,
  type RevealPhase,
} from "./reveal-phase";

const run = (events: RevealEvent[]): RevealPhase =>
  events.reduce<RevealPhase>((phase, event) => nextPhase(phase, event), "waiting");

describe("reveal phases (DESIGN.md, กาชา reveal)", () => {
  it("waits, waits for a tap, builds up, reveals, celebrates, then is done", () => {
    expect(run(["cardReady"])).toBe("ready");
    expect(run(["cardReady", "flip"])).toBe("charging");
    expect(run(["cardReady", "flip", "timeUp"])).toBe("hushed");
    expect(run(["cardReady", "flip", "timeUp", "timeUp"])).toBe("revealing");
    expect(run(["cardReady", "flip", "timeUp", "timeUp", "timeUp"])).toBe("celebrating");
    expect(run(["cardReady", "flip", "timeUp", "timeUp", "timeUp", "timeUp"])).toBe("done");
  });

  it("a fade (reduced motion) has no build-up", () => {
    expect(run(["cardReady", "fade"])).toBe("revealing");
  });

  it("can be skipped while building up, hushed, revealing and celebrating", () => {
    expect(run(["cardReady", "flip", "skip"])).toBe("done");
    expect(run(["cardReady", "flip", "timeUp", "skip"])).toBe("done");
    expect(run(["cardReady", "flip", "timeUp", "timeUp", "skip"])).toBe("done");
    expect(run(["cardReady", "flip", "timeUp", "timeUp", "timeUp", "skip"])).toBe("done");
  });

  it("the card is face down until the hush is over, and the show runs from the tap", () => {
    const phases = Object.entries(REVEAL_SHOW);
    expect(phases.filter(([, show]) => show.faceUp).map(([name]) => name).sort()).toEqual([
      "celebrating",
      "done",
      "revealing",
    ]);
    expect(phases.filter(([, show]) => show.playing).map(([name]) => name).sort()).toEqual([
      "celebrating",
      "charging",
      "hushed",
      "revealing",
    ]);
  });

  it("the card does not turn before it is ready, and only a flip turns it", () => {
    expect(run(["flip"])).toBe("waiting");
    expect(run(["skip", "timeUp"])).toBe("waiting");
    expect(run(["cardReady", "timeUp", "skip"])).toBe("ready");
  });

  it("nothing moves it once it is done", () => {
    const events: RevealEvent[] = ["cardReady", "flip", "fade", "timeUp", "skip"];
    for (const event of events) {
      expect(nextPhase("done", event)).toBe("done");
    }
  });
});

describe("reveal timing (F1-3d AC24, DESIGN.md)", () => {
  const { full, reduced } = REVEAL_TIMING;
  const landed = IMAGE_WAIT_MS + full.buildUpMs + full.hushMs + full.flashMs + full.turnMs;
  const named = landed + full.stampDelayMs + 3 * full.stampStepMs + full.stampLandMs;

  it("charges 2.2s, hushes 0.4s, bursts at 2.6s after the tap and lands at 3.7s", () => {
    expect(full.buildUpMs).toBe(2200);
    expect(full.hushMs).toBe(400);
    expect(full.buildUpMs + full.hushMs + full.flashMs + full.turnMs).toBe(3700);
  });

  it("lands within 7s even when the picture is given up on", () => {
    expect(landed).toBeLessThanOrEqual(7000);
  });

  it("has the whole name down within 8s", () => {
    expect(named).toBeLessThanOrEqual(8000);
  });

  it("waits face down for at least 1.5s before the card can be tapped", () => {
    expect(full.minWaitMs).toBeGreaterThanOrEqual(1500);
  });

  it("the flash is short, and the light burst ends before the card lands", () => {
    expect(full.flashMs).toBeGreaterThan(0);
    expect(full.flashMs).toBeLessThanOrEqual(200);
    expect(full.burstMs).toBeLessThanOrEqual(full.flashMs + full.turnMs);
  });

  it("stamps a four-letter type letter by letter, in 600ms at most", () => {
    expect(full.stampStepMs).toBeGreaterThanOrEqual(100);
    expect(full.stampStepMs).toBeLessThanOrEqual(140);
    expect(3 * full.stampStepMs + full.stampLandMs).toBeLessThanOrEqual(600);
  });

  it("celebrates once, and has stopped within 5s of the landing", () => {
    expect(full.celebrateMs).toBeGreaterThan(named - landed);
    expect(full.celebrateMs).toBeLessThanOrEqual(5000);
  });

  it("splashes the house colour for about half a second, and buzzes for a moment", () => {
    expect(full.splashMs).toBeGreaterThanOrEqual(300);
    expect(full.splashMs).toBeLessThanOrEqual(600);
    expect(full.vibrateMs).toBeGreaterThan(0);
    expect(full.vibrateMs).toBeLessThanOrEqual(60);
  });

  it("the name is stamped only in the celebration, and hidden before it", () => {
    expect(Object.fromEntries(Object.entries(REVEAL_SHOW).map(([p, show]) => [p, show.name]))).toEqual({
      waiting: "hidden",
      ready: "hidden",
      charging: "hidden",
      hushed: "hidden",
      revealing: "hidden",
      celebrating: "stamping",
      done: "shown",
    });
  });

  it("reduced motion stays a short fade with no charge, no hush and no celebration", () => {
    expect([reduced.buildUpMs, reduced.hushMs, reduced.flashMs, reduced.burstMs, reduced.celebrateMs]).toEqual([0, 0, 0, 0, 0]);
    expect([reduced.splashMs, reduced.stampDelayMs, reduced.stampStepMs, reduced.stampLandMs, reduced.vibrateMs]).toEqual([0, 0, 0, 0, 0]);
    expect(reduced.turnMs).toBeLessThanOrEqual(300);
  });
});
