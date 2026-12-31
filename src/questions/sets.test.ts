import { describe, expect, it } from "vitest";
import { evaluateExpression } from "../expression/evaluate";
import { canonicalFactorValues } from "./factors";
import { formatQuestionSetId, launchNumberAt } from "./schedule";
import { type Question, QuestionSetSchema } from "./schema";

/** How many days of sets must be left after today; fewer fails CI while there is still time to write more. */
const DAYS_OF_SETS_KEPT_READY = 14;
/** Sets from 071 on, and 003, which was 070 until the relaunch swapped them, were written with a margin around the rounding, so an answer never turns on a constant's last digit. */
const hasRoundingMargin = (launch: number) => launch >= 71 || launch === 3;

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
  it("never reuse a question id", () => {
    const ids = Object.values(publishedSets).flatMap((document) =>
      QuestionSetSchema.parse(document).questions.map(({ id }) => id),
    );
    expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);
  });
  it("keep answers clear of a rounding boundary in 003 and from 071 on", () => {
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
