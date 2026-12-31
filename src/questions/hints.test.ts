import { describe, expect, it } from "vitest";
import { type Question, QuestionSetSchema } from "./schema";

/** A marathon in 300-yard drives: the 300 is in the prompt, the two factors aren't. */
const QUESTION: Question = {
  id: "drives",
  category: "Sport",
  prompt: "How many 300-yard golf drives would cover a marathon?",
  unit: "drives",
  rounding: "ceil",
  roundingNote: "Round up.",
  factors: [
    { key: "km", label: "Marathon", unit: "km", value: 42.195, source: "WA" },
    { key: "d", label: "Drive", unit: "yd", value: 300, source: "Given" },
  ],
  formula: "km * 1000 / (d * 0.9144)",
};
const SETUP = "Turn both lengths into the same unit, then divide.";

function issuesOf(hints: unknown) {
  const result = QuestionSetSchema.safeParse({
    id: "test",
    questions: [{ ...QUESTION, hints }],
  });
  return result.success
    ? []
    : result.error.issues.map((issue) => issue.path.slice(2).join("."));
}

describe("a question's hints", () => {
  it("are optional", () => {
    expect(issuesOf(undefined)).toEqual([]);
  });
  it("can be all three, or a setup alone", () => {
    expect(issuesOf({ setup: SETUP })).toEqual([]);
    expect(
      issuesOf({
        term: "A drive is the long first shot.",
        numbers: { factors: ["km"], conversions: ["1 yard = 0.9144 m"] },
        setup: SETUP,
      }),
    ).toEqual([]);
  });
  it("always have a setup", () => {
    expect(issuesOf({ term: "A drive is a shot." })).toEqual(["hints.setup"]);
  });
  it("name only the question's own factors, and at least one number", () => {
    expect(
      issuesOf({
        setup: SETUP,
        numbers: { factors: ["km", "mi"], conversions: [] },
      }),
    ).toEqual(["hints.numbers.factors.1"]);
    expect(
      issuesOf({ setup: SETUP, numbers: { factors: [], conversions: [] } }),
    ).toEqual(["hints.numbers"]);
  });
  it.each(["term", "setup"])(
    "refuse a %s that says the answer or a factor the prompt doesn't",
    (kind) => {
      const issues = (text: string) => issuesOf({ setup: SETUP, [kind]: text });
      expect(issues("It comes to 154 drives.")).toEqual([`hints.${kind}`]);
      expect(issues("A marathon is about 42 km.")).toEqual([`hints.${kind}`]);
      expect(issues("A marathon is 42.195 km.")).toEqual([`hints.${kind}`]);
    },
  );
  it("may repeat a number from the prompt in a term, but a setup has none at all", () => {
    expect(
      issuesOf({ setup: SETUP, term: "300 yards is a long drive." }),
    ).toEqual([]);
    expect(issuesOf({ setup: "Divide by the 300 yards." })).toEqual([
      "hints.setup",
    ]);
    expect(issuesOf({ setup: "Halve the carbon-14." })).toEqual([]);
  });
});
