import { describe, expect, it } from "vitest";
import { isOutOfDate, routeFor } from "./route";

// Noon Eastern on October 26, 2026: launch 3.
const LAUNCH_3 = new Date("2026-10-26T16:00:00Z");
// Noon Eastern two days before launch 1.
const BEFORE_LAUNCH = new Date("2026-10-22T16:00:00Z");

describe("routeFor", () => {
  it("plays today's launch with no address", () => {
    expect(routeFor("", LAUNCH_3)).toEqual({ screen: "today", launch: 3 });
  });
  it("lists the archive", () => {
    expect(routeFor("?archive", LAUNCH_3)).toEqual({
      screen: "archive",
      today: 3,
    });
  });
  it("replays a past launch apart from today's run", () => {
    expect(routeFor("?launch=1", LAUNCH_3)).toEqual({
      screen: "replay",
      launch: 1,
    });
  });
  it("treats today's own number as today", () => {
    expect(routeFor("?launch=3", LAUNCH_3)).toEqual({
      screen: "today",
      launch: 3,
    });
  });
  it("keeps future launches shut unless testing", () => {
    expect(routeFor("?launch=4", LAUNCH_3)).toEqual({
      screen: "not-yet",
      launch: 4,
    });
    expect(routeFor("?launch=4&test", LAUNCH_3)).toEqual({
      screen: "replay",
      launch: 4,
    });
  });
  it("counts down before the first launch, but lets any set be tested", () => {
    expect(routeFor("", BEFORE_LAUNCH)).toEqual({
      screen: "countdown",
      days: 2,
    });
    expect(routeFor("?archive", BEFORE_LAUNCH)).toEqual({
      screen: "countdown",
      days: 2,
    });
    expect(routeFor("?launch=1", BEFORE_LAUNCH)).toEqual({
      screen: "replay",
      launch: 1,
    });
  });
});

describe("isOutOfDate", () => {
  const JUST_BEFORE_MIDNIGHT = new Date("2026-10-27T03:59:59Z");
  const MIDNIGHT = new Date("2026-10-27T04:00:00Z");
  const TWO_DAYS_ON = new Date("2026-10-28T04:00:00Z");
  const today = routeFor("", LAUNCH_3);

  it("keeps today's launch until midnight Eastern", () => {
    expect(isOutOfDate(today, JUST_BEFORE_MIDNIGHT, false)).toBe(false);
    expect(isOutOfDate(today, MIDNIGHT, false)).toBe(true);
  });
  it("lets a run under way at midnight be finished the next day, and no later", () => {
    expect(isOutOfDate(today, MIDNIGHT, true)).toBe(false);
    expect(isOutOfDate(today, TWO_DAYS_ON, true)).toBe(true);
  });
  it("moves the archive and the countdown on with the day, and opens a launch that was still to come", () => {
    const archive = routeFor("?archive", LAUNCH_3);
    expect(isOutOfDate(archive, LAUNCH_3, false)).toBe(false);
    expect(isOutOfDate(archive, MIDNIGHT, false)).toBe(true);
    const countdown = routeFor("", BEFORE_LAUNCH);
    expect(isOutOfDate(countdown, BEFORE_LAUNCH, false)).toBe(false);
    expect(isOutOfDate(countdown, LAUNCH_3, false)).toBe(true);
    const next = routeFor("?launch=4", LAUNCH_3);
    expect(isOutOfDate(next, LAUNCH_3, false)).toBe(false);
    expect(isOutOfDate(next, MIDNIGHT, false)).toBe(true);
  });
  it("never interrupts a replay", () => {
    const replay = routeFor("?launch=1", LAUNCH_3);
    expect(isOutOfDate(replay, TWO_DAYS_ON, true)).toBe(false);
  });
});
