import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  firstLaunchDateInFull,
  launchDateLabel,
  launchNumberAt,
  launchNumberFromAddress,
} from "./schedule";

// Launch 1 is January 1, 2027, when the East Coast is on standard time (UTC−5).
describe("launchNumberAt", () => {
  it.each([
    ["2027-01-01T05:00:00Z", 1, "midnight Eastern starts launch 1"],
    ["2027-01-01T04:59:59Z", 0, "a second earlier is still the day before"],
    ["2027-01-02T04:59:59Z", 1, "launch 1 runs to the next Eastern midnight"],
    ["2027-01-02T05:00:00Z", 2, "the next Eastern midnight starts launch 2"],
  ])("%s is launch %i: %s", (time, launch) => {
    expect(launchNumberAt(new Date(time))).toBe(launch);
  });

  it("rolls over at midnight Eastern after the clocks change, on daylight time (UTC−4)", () => {
    // March 14 is launch 73; daylight time began at 2 a.m. that morning.
    expect(launchNumberAt(new Date("2027-03-15T03:59:59Z"))).toBe(73);
    expect(launchNumberAt(new Date("2027-03-15T04:00:00Z"))).toBe(74);
  });
});

describe("the same moment everywhere", () => {
  it("is already launch 1 at 9 p.m. on New Year’s Eve in Los Angeles", () => {
    expect(launchNumberAt(new Date("2026-12-31T21:00:00-08:00"))).toBe(1);
  });
});

describe("launchNumberFromAddress", () => {
  it("reads a launch named in the address", () => {
    expect(launchNumberFromAddress("?launch=12")).toBe(12);
  });
  it.each(["", "?launch=", "?launch=0", "?launch=abc", "?launch=1.5"])(
    "ignores %j",
    (search) => {
      expect(launchNumberFromAddress(search)).toBeNull();
    },
  );
});

describe("launchDateLabel", () => {
  it("names each launch's calendar date", () => {
    expect(launchDateLabel(1)).toBe("Fri, Jan 1");
    expect(launchDateLabel(100)).toBe("Sat, Apr 10");
  });
});

describe("firstLaunchDateInFull", () => {
  it("names the Eastern day launch 1 starts, not the evening before", () => {
    expect(firstLaunchDateInFull()).toBe("Friday, January 1");
    const midnightEastern = new Date("2027-01-01T00:00:00-05:00");
    expect(launchNumberAt(midnightEastern)).toBe(1);
    expect(firstLaunchDateInFull()).toBe(
      midnightEastern.toLocaleDateString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
        timeZone: "America/New_York",
      }),
    );
  });
});

describe("the launch of the day, over the years", () => {
  const HOUR_MS = 3_600_000;
  it.each([
    [
      "2027-03-14T04:59:59Z",
      72,
      "the last second before the day the clocks go forward",
    ],
    ["2027-03-14T05:00:00Z", 73, "midnight on the day the clocks go forward"],
    ["2027-03-15T03:59:59Z", 73, "that day lasts 23 hours"],
    ["2027-03-15T04:00:00Z", 74, "and ends at midnight daylight time"],
    [
      "2027-11-07T03:59:59Z",
      310,
      "the last second before the day the clocks go back",
    ],
    ["2027-11-07T04:00:00Z", 311, "midnight on the day the clocks go back"],
    ["2027-11-08T04:59:59Z", 311, "that day lasts 25 hours"],
    ["2027-11-08T05:00:00Z", 312, "and ends at midnight standard time"],
    ["2028-01-01T04:59:59Z", 365, "the old year ends at midnight Eastern"],
    ["2028-01-01T05:00:00Z", 366, "and the new one begins"],
    ["2028-02-29T17:00:00Z", 425, "a leap day has a launch of its own"],
    ["2028-03-01T17:00:00Z", 426, "and so does the day after it"],
  ])("%s is launch %d: %s", (time, launch) => {
    expect(launchNumberAt(new Date(time))).toBe(launch);
  });
  it("goes up by one each day at noon Eastern, for four years", () => {
    // 17:00 UTC is noon or 1 p.m. Eastern all year round.
    const first = Date.parse("2027-01-01T17:00:00Z");
    for (let day = 0; day < 4 * 366; day += 1)
      expect(launchNumberAt(new Date(first + day * 24 * HOUR_MS))).toBe(
        day + 1,
      );
  });
  it("never goes back as time goes on, and never skips a launch", () => {
    const times = fc.integer({
      min: Date.parse("2026-12-01T00:00:00Z"),
      max: Date.parse("2029-03-31T00:00:00Z"),
    });
    const upToADay = fc.integer({ min: 0, max: 23 * HOUR_MS });
    fc.assert(
      fc.property(times, upToADay, (time, later) => {
        const step =
          launchNumberAt(new Date(time + later)) -
          launchNumberAt(new Date(time));
        expect([0, 1]).toContain(step);
      }),
    );
  });
  it("names the leap day and the turn of the year", () => {
    expect(launchDateLabel(425)).toMatch(/Feb 29/);
    expect(launchDateLabel(366)).toMatch(/Jan 1/);
  });
});
