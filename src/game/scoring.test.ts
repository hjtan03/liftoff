import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  describeMiss,
  EXACT_ANSWER_BONUS_POINTS,
  MAX_POINTS_PER_STAGE,
  maxTotalPoints,
  scoreGuess,
} from "./scoring";

describe("fuel", () => {
  it("is worth at most 1000 for closeness plus the 250 exact bonus, times the stages", () => {
    expect(EXACT_ANSWER_BONUS_POINTS).toBe(250);
    expect(MAX_POINTS_PER_STAGE).toBe(1250);
    expect(maxTotalPoints(5)).toBe(6250);
  });

  it.each([
    [110, 853],
    [150, 509],
    [200, 315],
    [300, 160],
    [1000, 22],
  ])("falls off smoothly: a guess of %i for 100 earns %i", (guess, points) => {
    expect(scoreGuess({ answer: 100, guess }).points).toBe(points);
  });

  it("treats too high and too low by the same factor alike", () => {
    expect(scoreGuess({ answer: 100, guess: 50 }).points).toBe(
      scoreGuess({ answer: 100, guess: 200 }).points,
    );
  });

  it("gives something for even a wild guess", () => {
    expect(scoreGuess({ answer: 100, guess: 2000 }).points).toBeGreaterThan(0);
  });

  it("adds the exact bonus when the guess rounds to the answer", () => {
    const result = scoreGuess({ answer: 506, guess: 506.4 });
    expect(result.exact).toBe(true);
    expect(result.points).toBe(1250);
    expect(result.emoji).toBe("🎯");
  });
});

describe("tiers", () => {
  it.each([
    [506, "docked", "🎯"],
    [92, "moonshot", "🟢"],
    [109, "moonshot", "🟢"],
    [55, "orbit", "🟡"],
    [149, "orbit", "🟡"],
    [40, "suborbital", "🟠"],
    [290, "suborbital", "🟠"],
    [30, "scrubbed", "🔴"],
    [400, "scrubbed", "🔴"],
  ])("a guess of %i for 100 is %s", (guess, tier, emoji) => {
    const answer = guess === 506 ? 506 : 100;
    const result = scoreGuess({ answer, guess });
    expect(result.tier).toBe(tier);
    expect(result.emoji).toBe(emoji);
    expect(result.hit).toBe(tier !== "scrubbed");
  });
});

describe("describeMiss", () => {
  it.each([
    [100, "right on"],
    [88, "12% low"],
    [135, "35% high"],
    [240, "2.4× too high"],
    [25, "4.0× too low"],
  ])("a guess of %i for 100 reads %s", (guess, text) => {
    expect(describeMiss(scoreGuess({ answer: 100, guess }))).toBe(text);
  });
});

describe("the edges of the tiers", () => {
  const tierOf = (guess: number, answer = 1000) =>
    scoreGuess({ answer, guess }).tier;
  it.each([
    [1000.49, "docked"],
    [999.5, "docked"],
    [1000.5, "moonshot"],
    [999.49, "moonshot"],
    [1100, "moonshot"],
    [900, "moonshot"],
    [1100.01, "orbit"],
    [899.99, "orbit"],
    [1500, "orbit"],
    [500, "orbit"],
    [1500.01, "suborbital"],
    [499.99, "suborbital"],
    [3000, "suborbital"],
    [3000.01, "scrubbed"],
    [333.33, "scrubbed"],
    [333.34, "suborbital"],
  ])("a guess of %d for 1,000 is %s", (guess, tier) => {
    expect(tierOf(guess)).toBe(tier);
  });
  it("counts exactly three times off as within 3×, whatever the answer", () => {
    for (let answer = 3; answer <= 3000; answer += 3) {
      expect(tierOf(answer * 3, answer)).toBe("suborbital");
      // A third of 3 is 1, and everything from 1 up is checked the same way.
      expect(tierOf(answer / 3, answer)).toBe("suborbital");
    }
  });
});

describe("fuel, for any answer and guess", () => {
  const answers = fc.integer({ min: 1, max: 1e12 });
  /** How many times too high a guess is, spread evenly over the log scale from 10⁻⁶ to 10⁶. */
  const factors = fc
    .double({ min: -6, max: 6, noNaN: true })
    .map((exponent) => 10 ** exponent);

  it("is the same for too high and too low by the same factor", () => {
    fc.assert(
      fc.property(answers, factors, (answer, factor) => {
        const high = scoreGuess({ answer, guess: answer * factor });
        const low = scoreGuess({ answer, guess: answer / factor });
        // The exact bonus goes by rounding to the answer, not by the ratio.
        fc.pre(!high.exact && !low.exact);
        // A half point can round either way on the last bit of a logarithm.
        expect(Math.abs(high.points - low.points)).toBeLessThanOrEqual(1);
      }),
    );
  });

  it("never falls as a guess gets closer from the same side", () => {
    fc.assert(
      fc.property(answers, factors, factors, (answer, one, other) => {
        fc.pre(one >= 1 === other >= 1);
        const isOneCloser =
          Math.abs(Math.log(one)) <= Math.abs(Math.log(other));
        const [closer, further] = isOneCloser ? [one, other] : [other, one];
        expect(
          scoreGuess({ answer, guess: answer * closer }).points,
        ).toBeGreaterThanOrEqual(
          scoreGuess({ answer, guess: answer * further }).points,
        );
      }),
    );
  });

  it("is a whole number from 0 to 1,250, and only an exact answer earns more than 1,000", () => {
    fc.assert(
      fc.property(answers, factors, (answer, factor) => {
        const { points, exact, hit, tier } = scoreGuess({
          answer,
          guess: answer * factor,
        });
        expect(Number.isInteger(points)).toBe(true);
        expect(points).toBeGreaterThanOrEqual(0);
        expect(points).toBeLessThanOrEqual(exact ? 1250 : 1000);
        expect(hit).toBe(tier !== "scrubbed");
      }),
    );
  });
});
