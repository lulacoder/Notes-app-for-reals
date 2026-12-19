import { describe, expect, it } from "vitest";
import { dragPosition, lockDirection, releaseVelocity, settlesOpen, springPath } from "@/lib/use-sidebar-drawer";

describe("lockDirection", () => {
  it.each([
    [3, 2, null],
    [10, 2, "horizontal"],
    [-10, 2, "horizontal"],
    [2, 10, "vertical"],
    // Close to diagonal counts as scrolling.
    [10, 9, "vertical"],
    [12, 10, "horizontal"],
  ])("reads a move of %i, %i as %s", (dx, dy, expected) => {
    expect(lockDirection(dx, dy)).toBe(expected);
  });
});

describe("releaseVelocity", () => {
  it("measures only the last moments of the drag", () => {
    const samples = [
      { x: 0, time: 0 },
      { x: 300, time: 400 },
      { x: 290, time: 450 },
      { x: 250, time: 480 },
    ];
    expect(releaseVelocity(samples, 490)).toBeCloseTo(-50 / 80);
  });

  it("is zero when the finger paused before letting go", () => {
    expect(
      releaseVelocity(
        [
          { x: 0, time: 0 },
          { x: 200, time: 50 },
        ],
        400,
      ),
    ).toBe(0);
  });

  it("still reads a flick when a slow phone delivers few touches", () => {
    expect(
      releaseVelocity(
        [
          { x: 0, time: 0 },
          { x: 100, time: 90 },
        ],
        150,
      ),
    ).toBeCloseTo(100 / 90);
    expect(releaseVelocity([{ x: 0, time: 0 }], 10)).toBe(0);
  });

  it("caps impossible speeds", () => {
    expect(
      releaseVelocity(
        [
          { x: 0, time: 0 },
          { x: 300, time: 1 },
        ],
        5,
      ),
    ).toBe(5);
  });
});

describe("settlesOpen", () => {
  it("goes to the nearest side when released slowly", () => {
    expect(settlesOpen(-100, 300, 0.1)).toBe(true);
    expect(settlesOpen(-200, 300, 0.1)).toBe(false);
  });

  it("follows a flick wherever the drawer is", () => {
    expect(settlesOpen(-290, 300, 0.6)).toBe(true);
    expect(settlesOpen(-10, 300, -0.6)).toBe(false);
  });
});

describe("dragPosition", () => {
  it("matches the finger, stops at closed, and resists past open", () => {
    expect(dragPosition(-123, 300)).toBe(-123);
    expect(dragPosition(-400, 300)).toBe(-300);
    expect(dragPosition(40, 300)).toBeGreaterThan(0);
    expect(dragPosition(1000, 300)).toBeLessThan(32);
  });
});

describe("springPath", () => {
  it("starts where the finger left off, ends on target, and never passes it", () => {
    for (const velocity of [0, 1, 5]) {
      const path = springPath(-200, 0, velocity);
      expect(path[0]).toBe(-200);
      expect(path.at(-1)).toBe(0);
      expect(Math.max(...path)).toBe(0);
    }
  });

  it("leaves at the finger's speed", () => {
    const [from, next] = springPath(-200, 0, 1);
    expect((next - from) / (1000 / 60)).toBeGreaterThan(0.9);
    expect(springPath(-200, 0, 3).length).toBeLessThan(springPath(-200, 0, 0).length);
  });

  it("has nowhere to go when already there", () => {
    expect(springPath(0, 0, 0)).toEqual([0, 0]);
  });
});
