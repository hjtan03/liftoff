import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  launchDateLabel,
  launchNumberAt,
  launchNumberFromAddress,
} from "./schedule";

// Launch 1 is October 24, 2026, when the East Coast is on daylight time (UTC−4).
describe("launchNumberAt", () => {
  it.each([
    ["2026-10-24T04:00:00Z", 1, "midnight Eastern starts launch 1"],
    ["2026-10-24T03:59:59Z", 0, "a second earlier is still the day before"],
    ["2026-10-25T03:59:59Z", 1, "launch 1 runs to the next Eastern midnight"],
    ["2026-10-25T04:00:00Z", 2, "the next Eastern midnight starts launch 2"],
  ])("%s is launch %i: %s", (time, launch) => {
    expect(launchNumberAt(new Date(time))).toBe(launch);
  });

  it("rolls over at midnight Eastern after the clocks change, on standard time (UTC−5)", () => {
    // November 1 is launch 9; daylight time ended at 2 a.m. that morning.
    expect(launchNumberAt(new Date("2026-11-02T04:59:59Z"))).toBe(9);
    expect(launchNumberAt(new Date("2026-11-02T05:00:00Z"))).toBe(10);
  });
});

describe("the same moment everywhere", () => {
  it("is already launch 1 at 9 p.m. on the 23rd in Los Angeles", () => {
    expect(launchNumberAt(new Date("2026-10-24T04:00:00Z"))).toBe(1);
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
    expect(launchDateLabel(1)).toBe("Sat, Oct 24");
    expect(launchDateLabel(69)).toBe("Thu, Dec 31");
  });
});

describe("the launch of the day, over the years", () => {
  const HOUR_MS = 3_600_000;
  it.each([
    [
      "2026-11-01T03:59:59Z",
      8,
      "the last second before the day the clocks go back",
    ],
    ["2026-11-01T04:00:00Z", 9, "midnight on the day the clocks go back"],
    ["2026-11-02T04:59:59Z", 9, "that day lasts 25 hours"],
    ["2026-11-02T05:00:00Z", 10, "and ends at midnight standard time"],
    ["2027-03-14T05:00:00Z", 142, "midnight on the day the clocks go forward"],
    ["2027-03-15T03:59:59Z", 142, "that day lasts 23 hours"],
    ["2027-03-15T04:00:00Z", 143, "and ends at midnight daylight time"],
    ["2027-01-01T04:59:59Z", 69, "the old year ends at midnight Eastern"],
    ["2027-01-01T05:00:00Z", 70, "and the new one begins"],
    ["2028-02-29T17:00:00Z", 494, "a leap day has a launch of its own"],
    ["2028-03-01T17:00:00Z", 495, "and so does the day after it"],
  ])("%s is launch %d: %s", (time, launch) => {
    expect(launchNumberAt(new Date(time))).toBe(launch);
  });
  it("goes up by one each day at noon Eastern, for four years", () => {
    // 17:00 UTC is noon or 1 p.m. Eastern all year round.
    const first = Date.parse("2026-10-24T17:00:00Z");
    for (let day = 0; day < 4 * 366; day += 1)
      expect(launchNumberAt(new Date(first + day * 24 * HOUR_MS))).toBe(
        day + 1,
      );
  });
  it("never goes back as time goes on, and never skips a launch", () => {
    const times = fc.integer({
      min: Date.parse("2026-10-01T00:00:00Z"),
      max: Date.parse("2028-12-31T00:00:00Z"),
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
    expect(launchDateLabel(494)).toMatch(/Feb 29/);
    expect(launchDateLabel(70)).toMatch(/Jan 1/);
  });
});
