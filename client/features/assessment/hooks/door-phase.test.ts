import { describe, expect, it } from "vitest";
import { DOOR_MS, type DoorEvent, type DoorPhase, nextDoorPhase } from "./door-phase";

const run = (events: DoorEvent[]): DoorPhase =>
  events.reduce<DoorPhase>((phase, event) => nextDoorPhase(phase, event), "idle");

describe("door phases (DESIGN.md, Intro)", () => {
  it("opens with a show, then the reader is in", () => {
    expect(run(["open"])).toBe("playing");
    expect(run(["open", "enter"])).toBe("entered");
  });

  it("can be entered without the show", () => {
    expect(run(["enter"])).toBe("entered");
  });

  it("a second press does not start the show again", () => {
    expect(run(["open", "open"])).toBe("playing");
  });

  it("nothing moves it once the reader is in", () => {
    expect(run(["enter", "open"])).toBe("entered");
    expect(run(["enter", "enter"])).toBe("entered");
  });

  it("the show takes 3.4s", () => {
    expect(DOOR_MS).toBe(3400);
  });
});
