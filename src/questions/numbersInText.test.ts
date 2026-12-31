import { describe, expect, it } from "vitest";
import { numbersInText, textGivesAway } from "./numbersInText";

describe("numbersInText", () => {
  it.each<[string, number[]]>([
    ["Divide by the distance.", []],
    ["It is 1,250.5 m tall.", [1250.5]],
    ["About 5.5 million a day", [5.5, 5_500_000]],
    ["12% alcohol", [12, 0.12]],
    ["Seven days, twenty-four hours", [7, 24]],
    ["two hundred steps", [2, 200]],
    ["An IPv4 address, one of many", []],
    ["often weighted", []],
    ["Carbon-14 and a 300-yard drive", [300]],
  ])("reads %s", (text, numbers) => {
    expect(numbersInText(text)).toEqual(numbers);
  });
});

describe("textGivesAway", () => {
  it("catches the value, and a round figure for it", () => {
    expect(textGivesAway("about 150 million km", 149_597_870.7)).toBe(true);
    expect(textGivesAway("a leap year has 366 days", 365)).toBe(true);
    expect(textGivesAway("around 100 days", 184)).toBe(false);
  });
});
