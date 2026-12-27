export type RevealPhase =
  | "waiting"
  | "ready"
  | "charging"
  | "hushed"
  | "revealing"
  | "celebrating"
  | "done";
/** `flip` turns the card after a build-up; `fade` is the reduced-motion turn, with none. */
export type RevealEvent = "cardReady" | "flip" | "fade" | "timeUp" | "skip";

const TRANSITIONS: Record<RevealPhase, Partial<Record<RevealEvent, RevealPhase>>> = {
  waiting: { cardReady: "ready" },
  ready: { flip: "charging", fade: "revealing" },
  charging: { timeUp: "hushed", skip: "done" },
  hushed: { timeUp: "revealing", skip: "done" },
  revealing: { timeUp: "celebrating", skip: "done" },
  celebrating: { timeUp: "done", skip: "done" },
  done: {},
};

export function nextPhase(phase: RevealPhase, event: RevealEvent): RevealPhase {
  return TRANSITIONS[phase][event] ?? phase;
}

/**
 * What each phase shows. `faceUp`: the result and the house colour are out. `playing`: the show is
 * running, so it takes the timing variables and can be skipped. `name`: the type name is held
 * back until the celebration stamps it down. A new phase has to fill all of them in.
 */
export type NameState = "hidden" | "stamping" | "shown";

export const REVEAL_SHOW: Record<RevealPhase, { faceUp: boolean; playing: boolean; name: NameState }> = {
  waiting: { faceUp: false, playing: false, name: "hidden" },
  ready: { faceUp: false, playing: false, name: "hidden" },
  charging: { faceUp: false, playing: true, name: "hidden" },
  hushed: { faceUp: false, playing: true, name: "hidden" },
  revealing: { faceUp: true, playing: true, name: "hidden" },
  celebrating: { faceUp: true, playing: true, name: "stamping" },
  done: { faceUp: true, playing: false, name: "shown" },
};

export type MotionMode = "full" | "reduced";

type RevealTiming = {
  minWaitMs: number;
  buildUpMs: number;
  hushMs: number;
  flashMs: number;
  turnMs: number;
  burstMs: number;
  celebrateMs: number;
  splashMs: number;
  /** From the landing of the card to the first letter of the name. */
  stampDelayMs: number;
  stampStepMs: number;
  stampLandMs: number;
  vibrateMs: number;
};

export const REVEAL_TIMING: Record<MotionMode, RevealTiming> = {
  full: { minWaitMs: 1500, buildUpMs: 2200, hushMs: 400, flashMs: 200, turnMs: 900, burstMs: 700, celebrateMs: 4300, splashMs: 500, stampDelayMs: 300, stampStepMs: 120, stampLandMs: 200, vibrateMs: 40 },
  reduced: { minWaitMs: 600, buildUpMs: 0, hushMs: 0, flashMs: 0, turnMs: 200, burstMs: 0, celebrateMs: 0, splashMs: 0, stampDelayMs: 0, stampStepMs: 0, stampLandMs: 0, vibrateMs: 0 },
};

/** How long a phase lasts by itself; null for a phase that waits for something else. */
export function phaseMs(phase: RevealPhase, timing: RevealTiming): number | null {
  if (phase === "charging") return timing.buildUpMs;
  if (phase === "hushed") return timing.hushMs;
  if (phase === "revealing") return timing.flashMs + timing.turnMs;
  if (phase === "celebrating") return timing.celebrateMs;
  return null;
}

type RevealVariable =
  | "--reveal-build-up"
  | "--reveal-hush"
  | "--reveal-flash"
  | "--reveal-turn"
  | "--reveal-burst"
  | "--reveal-celebrate"
  | "--reveal-splash"
  | "--reveal-stamp-delay"
  | "--reveal-stamp-step"
  | "--reveal-stamp-land";

/** The CSS variables the reveal animations read. */
export function revealStyle(timing: RevealTiming): Record<RevealVariable, string> {
  return {
    "--reveal-build-up": `${timing.buildUpMs}ms`,
    "--reveal-hush": `${timing.hushMs}ms`,
    "--reveal-flash": `${timing.flashMs}ms`,
    "--reveal-turn": `${timing.turnMs}ms`,
    "--reveal-burst": `${timing.burstMs}ms`,
    "--reveal-celebrate": `${timing.celebrateMs}ms`,
    "--reveal-splash": `${timing.splashMs}ms`,
    "--reveal-stamp-delay": `${timing.stampDelayMs}ms`,
    "--reveal-stamp-step": `${timing.stampStepMs}ms`,
    "--reveal-stamp-land": `${timing.stampLandMs}ms`,
  };
}

export const IMAGE_WAIT_MS = 3000;

/** From the flip: taps this close to it are the rest of a double tap, not a skip. */
export const TAP_GUARD_MS = 400;
