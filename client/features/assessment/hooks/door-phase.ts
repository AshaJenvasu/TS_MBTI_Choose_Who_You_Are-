export type DoorPhase = "idle" | "playing" | "entered";
/** `open` plays the show; `enter` goes in: pressed without a show, skipped, or the show is over. */
export type DoorEvent = "open" | "enter";

const TRANSITIONS: Record<DoorPhase, Partial<Record<DoorEvent, DoorPhase>>> = {
  idle: { open: "playing", enter: "entered" },
  playing: { enter: "entered" },
  entered: {},
};

export function nextDoorPhase(phase: DoorPhase, event: DoorEvent): DoorPhase {
  return TRANSITIONS[phase][event] ?? phase;
}

/** The whole show, from the press to the quiz. The door-* keyframes in globals.css share it out. */
export const DOOR_MS = 3400;
