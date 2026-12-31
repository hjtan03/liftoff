import { describe, expect, it } from "vitest";
import { evaluateExpression } from "../expression/evaluate";
import { canonicalFactorValues } from "./factors";
import {
  formatQuestionSetId,
  launchDateLabel,
  launchNumberAt,
} from "./schedule";
import { type Question, QuestionSetSchema } from "./schema";

/** How many days of sets must be left after today; fewer fails CI while there is still time to write more. */
const DAYS_OF_SETS_KEPT_READY = 14;
/** Sets from 070 on, and 001, which was 070 until the relaunch swapped them, keep a margin around the rounding, so an answer never turns on a constant's last digit. */
const hasRoundingMargin = (launch: number) => launch >= 70 || launch === 1;

/** Sets with a question about a holiday, and the day it has to play on: the holiday, or up to two days after New Year's Day for the first three. See "Seasonal questions" in docs/questions.md. */
const THEMED_SETS: [launch: number, date: string, holiday: string][] = [
  [1, "Fri, Jan 1", "New Year’s Day"],
  [2, "Sat, Jan 2", "the New Year"],
  [3, "Sun, Jan 3", "the New Year"],
  [33, "Tue, Feb 2", "Groundhog Day"],
  [37, "Sat, Feb 6", "Lunar New Year"],
  [45, "Sun, Feb 14", "Valentine’s Day"],
  [73, "Sun, Mar 14", "Pi Day"],
  [76, "Wed, Mar 17", "St. Patrick’s Day"],
  [87, "Sun, Mar 28", "Easter"],
  [91, "Thu, Apr 1", "April Fools’ Day"],
];

const publishedSets = import.meta.glob("/public/questions/*.json", {
  eager: true,
  import: "default",
});

describe("published question sets", () => {
  it("exist", () => {
    expect(Object.keys(publishedSets).length).toBeGreaterThan(0);
  });
  it("leave no launch without a set between 001 and the last one", () => {
    const publishedSetIds = Object.keys(publishedSets).map(
      parseSetIdFromFileName,
    );
    const setIdsOfEveryLaunchUpToTheLast = publishedSetIds.map((_, index) =>
      formatQuestionSetId(index + 1),
    );
    expect(new Set(publishedSetIds)).toEqual(
      new Set(setIdsOfEveryLaunchUpToTheLast),
    );
  });
  it(`reach at least ${DAYS_OF_SETS_KEPT_READY} days past today`, () => {
    const lastLaunch = Math.max(
      ...Object.keys(publishedSets).map(parseSetIdFromFileName).map(Number),
    );
    const daysLeft = lastLaunch - launchNumberAt(new Date());
    expect(
      daysLeft,
      `the last question set is ${formatQuestionSetId(lastLaunch)}, ${daysLeft} days from today: write more in public/questions/`,
    ).toBeGreaterThanOrEqual(DAYS_OF_SETS_KEPT_READY);
  });
  it("give every question a hint on how to work it out", () => {
    const withoutOne = Object.values(publishedSets)
      .flatMap((set) => QuestionSetSchema.parse(set).questions)
      .filter((question) => !question.hints?.setup)
      .map((question) => question.id);
    expect(withoutOne).toEqual([]);
  });
  it.each(THEMED_SETS)("play set %i on %s, for %s", (launch, date) => {
    expect(launchDateLabel(launch)).toBe(date);
  });
  it("never reuse a question id", () => {
    const ids = Object.values(publishedSets).flatMap((document) =>
      QuestionSetSchema.parse(document).questions.map(({ id }) => id),
    );
    expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);
  });
  it("keep answers clear of a rounding boundary in 001 and from 070 on", () => {
    const tooClose = Object.values(publishedSets)
      .map((document) => QuestionSetSchema.parse(document))
      .filter((set) => hasRoundingMargin(Number(set.id)))
      .flatMap((set) =>
        set.questions
          .filter((question) => !isClearOfRoundingBoundary(question))
          .map((question) => `${set.id} ${question.id}`),
      );
    expect(tooClose).toEqual([]);
  });
  for (const [path, document] of Object.entries(publishedSets)) {
    it(`${path} matches the schema and carries the id its file name promises`, () => {
      const set = QuestionSetSchema.parse(document);
      expect(set.id).toBe(parseSetIdFromFileName(path));
    });
  }
});

function parseSetIdFromFileName(publishedFilePath: string): string {
  return publishedFilePath.replace(/^.*\//, "").replace(/\.json$/, "");
}

/**
 * Whether the unrounded result is at least 0.5% of its value from where the
 * rounding would tip to the next whole number. Above 100 whole numbers are
 * closer together than that, so there the margin is a twentieth of a unit.
 */
function isClearOfRoundingBoundary(question: Question): boolean {
  const result = Number(
    evaluateExpression(
      question.formula,
      canonicalFactorValues(question.factors),
    ).toFixed(6),
  );
  const fraction = result - Math.floor(result);
  const distance =
    question.rounding === "round"
      ? Math.abs(fraction - 0.5)
      : Math.min(fraction, 1 - fraction);
  return distance >= (result < 100 ? result * 0.005 : 0.05);
}
