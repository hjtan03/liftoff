import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { formatNumber, parseNumberInput, plainDigits } from "./numbers";

describe("formatNumber", () => {
  it("keeps two decimals below ten", () => {
    expect(formatNumber(3.14159)).toBe("3.14");
  });
  it("keeps one decimal below a thousand", () => {
    expect(formatNumber(506.34)).toBe("506.3");
  });
  it("keeps no decimals and groups thousands from a thousand up", () => {
    expect(formatNumber(4010.526)).toBe("4,011");
  });
  it("honours an explicit digit count", () => {
    expect(formatNumber(42.195, 3)).toBe("42.195");
    expect(formatNumber(506.34, 0)).toBe("506");
  });
});

describe("parseNumberInput", () => {
  it("reads a plain number", () => {
    expect(parseNumberInput("4200")).toBe(4200);
  });
  it("reads k, m, and b suffixes in either case", () => {
    expect(parseNumberInput("4.2k")).toBe(4200);
    expect(parseNumberInput("4.2K")).toBe(4200);
    expect(parseNumberInput("2m")).toBe(2_000_000);
    expect(parseNumberInput("3b")).toBe(3_000_000_000);
  });
  it("ignores thousands separators, underscores, and whitespace", () => {
    expect(parseNumberInput("1,000")).toBe(1000);
    expect(parseNumberInput("4_000")).toBe(4000);
    expect(parseNumberInput(" 12 ")).toBe(12);
  });
  it("reads a comma as the decimal point where it can't be separating thousands", () => {
    expect(parseNumberInput("4,2")).toBe(4.2);
    expect(parseNumberInput("12,75")).toBe(12.75);
    expect(parseNumberInput("3,1416")).toBe(3.1416);
    expect(parseNumberInput("0,125")).toBe(0.125);
    expect(parseNumberInput(",5")).toBe(0.5);
    expect(parseNumberInput("4,2k")).toBe(4200);
  });
  it("still reads commas between groups of three as separators", () => {
    expect(parseNumberInput("21,196")).toBe(21196);
    expect(parseNumberInput("1,234,567")).toBe(1_234_567);
    expect(parseNumberInput("12,34,567")).toBe(1_234_567);
    expect(parseNumberInput("1,234.5")).toBe(1234.5);
    expect(parseNumberInput("4,200k")).toBe(4_200_000);
  });
  it("refuses a number too long to hold", () => {
    expect(parseNumberInput("9".repeat(400))).toBeNaN();
  });
  it("reads a leading decimal point", () => {
    expect(parseNumberInput(".5")).toBe(0.5);
  });
  it("returns NaN for empty, negative, exponent, trailing-point, and non-numeric input", () => {
    expect(parseNumberInput("")).toBeNaN();
    expect(parseNumberInput("-5")).toBeNaN();
    expect(parseNumberInput("1e3")).toBeNaN();
    expect(parseNumberInput("5.")).toBeNaN();
    expect(parseNumberInput("abc")).toBeNaN();
  });
});

describe("plainDigits", () => {
  it.each([
    [504, "504"],
    [1234567.891, "1234567.891"],
    [1e21, "1000000000000000000000"],
    [2.5e-7, "0.00000025"],
    [0.1 + 0.2, "0.3"],
    [-5, "-5"],
  ])("writes %d as %s", (value, text) => {
    expect(plainDigits(value)).toBe(text);
  });
  it("is read back as an answer, however large or small", () => {
    for (const value of [1e21, 1e100, 2.5e-7, 1 / 3])
      expect(parseNumberInput(plainDigits(value))).toBeCloseTo(value, 12);
  });
});

describe("numbers shown and typed back", () => {
  it("read back as themselves with their separators, and with a k, m or b", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 1e12 }), (value) => {
        expect(parseNumberInput(formatNumber(value))).toBe(value);
        expect(parseNumberInput(`${value}k`)).toBe(value * 1e3);
        expect(parseNumberInput(`${value} M`)).toBe(value * 1e6);
      }),
    );
  });
  it("whatever is typed reads as a positive number, zero or not a number", () => {
    fc.assert(
      fc.property(
        fc.string({ unit: fc.constantFrom(..."0123456789.,-+ekmb _") }),
        (text) => {
          const value = parseNumberInput(text);
          expect(Number.isNaN(value) || (value >= 0 && value < Infinity)).toBe(
            true,
          );
        },
      ),
    );
  });
});
