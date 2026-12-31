import { z } from "zod";
import { evaluateExpression } from "../expression/evaluate.js";
import { canonicalFactorValues } from "./factors.js";
import { textGivesAway } from "./numbersInText.js";
import { computeAnswer } from "./source.js";

/**
 * The contract between whoever produces a question set and the game. A
 * document never carries an answer: the game computes it from the formula
 * over the factors. The producer checks its documents against this schema;
 * the game trusts what it is served and imports only the types.
 */

const RoundingRuleSchema = z.enum(["round", "ceil", "floor"]);

const FactorSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  unit: z.string(),
  value: z.number(),
  source: z.string().min(1),
});

/**
 * What a player can pay fuel to see, one key for each HintKind in
 * src/game/scoring.ts. Every question that has hints has a setup.
 */
const HintsSchema = z.object({
  /** Explains a word in the question, without giving the number. */
  term: z.string().min(1).optional(),
  numbers: z
    .object({
      /** Keys of factors, shown with their own label, value and unit so they can't drift. */
      factors: z.array(z.string()),
      /** Constants written straight into the formula, such as "1 foot = 304.8 mm". */
      conversions: z.array(z.string().min(1)),
    })
    .refine(
      ({ factors, conversions }) => factors.length + conversions.length > 0,
      "a numbers hint must give at least one number",
    )
    .optional(),
  /** Says how to work it out, with no values. */
  setup: z.string().min(1),
});

const QuestionSchema = z
  .object({
    id: z.string().min(1),
    category: z.string().min(1),
    prompt: z.string().min(1),
    unit: z.string().min(1),
    rounding: RoundingRuleSchema,
    roundingNote: z.string().min(1),
    factors: z.array(FactorSchema).min(1),
    formula: z.string().min(1),
    hints: HintsSchema.optional(),
  })
  .superRefine((question, context) => {
    try {
      evaluateExpression(
        question.formula,
        canonicalFactorValues(question.factors),
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      context.addIssue({ code: "custom", path: ["formula"], message });
      return;
    }
    const { hints, factors, prompt } = question;
    if (!hints) return;
    const refuse = (path: (string | number)[], message: string) =>
      context.addIssue({ code: "custom", path: ["hints", ...path], message });

    hints.numbers?.factors.forEach((key, index) => {
      if (!factors.some((factor) => factor.key === key))
        refuse(["numbers", "factors", index], `"${key}" is not a factor`);
    });
    const answer = computeAnswer(question);
    const unstated = factors.filter(
      ({ value }) => !textGivesAway(prompt, value),
    );
    for (const kind of ["term", "setup"] as const) {
      const text = hints[kind];
      if (text === undefined) continue;
      if (kind === "setup" && /(?<![\p{L}\d]|\p{L}-)\d/u.test(text))
        refuse([kind], `"${text}" has a number in it`);
      else if (textGivesAway(text, answer))
        refuse([kind], `"${text}" gives away the answer, ${answer}`);
      else {
        const given = unstated.find(({ value }) => textGivesAway(text, value));
        if (given)
          refuse([kind], `"${text}" gives away ${given.label}, ${given.value}`);
      }
    }
  });

export const QuestionSetSchema = z.object({
  id: z.string().min(1),
  questions: z.array(QuestionSchema).min(1),
});

export type RoundingRule = z.infer<typeof RoundingRuleSchema>;
export type Factor = z.infer<typeof FactorSchema>;
export type Question = z.infer<typeof QuestionSchema>;
export type QuestionSet = z.infer<typeof QuestionSetSchema>;
