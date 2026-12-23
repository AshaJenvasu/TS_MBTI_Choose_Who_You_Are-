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
    expect(run(["cardReady", "flip", "timeUp"])).toBe("revealing");
    expect(run(["cardReady", "flip", "timeUp", "timeUp"])).toBe("celebrating");
    expect(run(["cardReady", "flip", "timeUp", "timeUp", "timeUp"])).toBe("done");
  });

  it("a fade (reduced motion) has no build-up", () => {
    expect(run(["cardReady", "fade"])).toBe("revealing");
  });

  it("can be skipped while building up, revealing and celebrating", () => {
    expect(run(["cardReady", "flip", "skip"])).toBe("done");
    expect(run(["cardReady", "flip", "timeUp", "skip"])).toBe("done");
    expect(run(["cardReady", "flip", "timeUp", "timeUp", "skip"])).toBe("done");
  });

  it("the card is face down until the build-up is over, and the show runs from the tap", () => {
    const phases = Object.entries(REVEAL_SHOW);
    expect(phases.filter(([, show]) => show.faceUp).map(([name]) => name).sort()).toEqual([
      "celebrating",
      "done",
      "revealing",
    ]);
    expect(phases.filter(([, show]) => show.playing).map(([name]) => name).sort()).toEqual([
      "celebrating",
      "charging",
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

describe("reveal timing (DESIGN.md: the name shows within 6s of the last answer, tap wait not counted)", () => {
  const { full, reduced } = REVEAL_TIMING;

  it("leaves 1s for the send and the result, even when the picture is given up on", () => {
    expect(IMAGE_WAIT_MS + full.buildUpMs + full.flashMs + full.turnMs).toBeLessThanOrEqual(5000);
  });

  it("builds some suspense: a face-down wait and a build-up before the turn", () => {
    expect(full.minWaitMs).toBeGreaterThanOrEqual(1500);
    expect(full.buildUpMs).toBeGreaterThanOrEqual(800);
  });

  it("the flash is short, and the light burst ends before the sparkles start", () => {
    expect(full.flashMs).toBeGreaterThan(0);
    expect(full.flashMs).toBeLessThanOrEqual(200);
    expect(full.burstMs).toBeLessThanOrEqual(full.flashMs + full.turnMs);
  });

  it("stamps a four-letter type inside the celebration, in 600ms at most", () => {
    const whole = 3 * full.stampStepMs + full.stampLandMs;
    expect(full.stampStepMs).toBeGreaterThanOrEqual(100);
    expect(full.stampStepMs).toBeLessThanOrEqual(140);
    expect(whole).toBeLessThanOrEqual(600);
    expect(whole).toBeLessThanOrEqual(full.celebrateMs);
    // The name is complete this long after the answer is sent, not counting the send and the wait
    // for a tap. Accepted in F1-3c as more than the old 5s; it must not creep further.
    expect(IMAGE_WAIT_MS + full.buildUpMs + full.flashMs + full.turnMs + whole).toBeLessThanOrEqual(5600);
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
      revealing: "hidden",
      celebrating: "stamping",
      done: "shown",
    });
  });

  it("reduced motion stays a short fade with no hold and no celebration", () => {
    expect(reduced.buildUpMs).toBe(0);
    expect(reduced.flashMs).toBe(0);
    expect(reduced.burstMs).toBe(0);
    expect(reduced.celebrateMs).toBe(0);
    expect([reduced.splashMs, reduced.stampStepMs, reduced.stampLandMs, reduced.vibrateMs]).toEqual([0, 0, 0, 0]);
    expect(reduced.turnMs).toBeLessThanOrEqual(300);
  });
});
