import { describe, expect, it } from "vitest";
import {
  formatDistance,
  routePosition,
  STOPS,
  stopIndexAt,
  stopReached,
} from "./journey";

const MAX = 6250;

describe("stopReached", () => {
  it.each([
    [0, "the launch pad"],
    [500, "the launch pad"],
    [1000, "the atmosphere"],
    [2500, "Mars"],
    [5000, "Saturn"],
    [6000, "Uranus"],
    [6250, "Neptune"],
  ])("a score of %i reaches %s", (score, name) => {
    expect(stopReached(score, MAX).name).toBe(name);
  });

  it("only a perfect score reaches Neptune", () => {
    expect(stopReached(MAX - 1, MAX).name).not.toBe("Neptune");
  });
});

describe("routePosition", () => {
  it("runs from 0 at the pad to the last stop at a perfect score", () => {
    expect(routePosition(0, MAX)).toBe(0);
    expect(routePosition(MAX, MAX)).toBe(STOPS.length - 1);
  });
  it("climbs with the score", () => {
    expect(routePosition(3000, MAX)).toBeGreaterThan(routePosition(2000, MAX));
  });
  it("carries the rocket stage by stage to where the whole score does", () => {
    const stagePoints = [1000, 0, 500, 1250, 200];
    let fuel = 0;
    let position = 0;
    for (const points of stagePoints) {
      fuel += points;
      const next = routePosition(fuel, MAX);
      expect(next).toBeGreaterThanOrEqual(position);
      position = next;
    }
    expect(Math.floor(position)).toBe(STOPS.indexOf(stopReached(fuel, MAX)));
  });
});

describe("formatDistance", () => {
  it("reads naturally at each scale", () => {
    expect(formatDistance(384_400)).toBe("384,400 km");
    expect(formatDistance(225_000_000)).toBe("225 million km");
    expect(formatDistance(4_500_000_000)).toBe("4.5 billion km");
  });
});

describe("the edges of the journey", () => {
  it("never passes Neptune or goes below the pad", () => {
    expect(routePosition(9999, 6250)).toBe(STOPS.length - 1);
    expect(routePosition(-5, 6250)).toBe(0);
  });
  it("never goes back as the score goes up", () => {
    let last = 0;
    for (let score = 1; score <= 6250; score += 1) {
      const position = routePosition(score, 6250);
      expect(position).toBeGreaterThan(last);
      last = position;
    }
  });
  it("counts a stop as reached at it, not just before it", () => {
    expect(stopIndexAt(2)).toBe(2);
    // Where floating point lands a hair short, the stop still counts.
    expect(stopIndexAt(2 - 1e-12)).toBe(2);
    expect(stopIndexAt(1.999)).toBe(1);
  });
});
