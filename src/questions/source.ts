import { evaluateExpression } from "../expression/evaluate.js";
import { formatNumber } from "../game/numbers.js";
import { canonicalFactorValues } from "./factors.js";
import type { Question, QuestionSet, RoundingRule } from "./schema.js";

export type LoadedQuestion = Question & { answer: number };
export type LoadedQuestionSet = { id: string; questions: LoadedQuestion[] };

const ROUNDING_FUNCTIONS: Record<RoundingRule, (value: number) => number> = {
  round: Math.round,
  ceil: Math.ceil,
  floor: Math.floor,
};

/** Six decimals absorb floating-point noise before the rounding rule applies. */
const UNROUNDED_RESULT_DECIMALS = 6;
const SHOWN_VALUE_DECIMALS = 3;
const SHOWN_RESULT_DECIMALS = 2;
const FORMULA_TOKEN = /[A-Za-z_][A-Za-z0-9_]*|\d*\.?\d+/g;
const FORMULA_OPERATOR = /[*/+-]/g;
const DISPLAY_OPERATORS: Record<string, string> = {
  "*": "×",
  "/": "÷",
  "+": "+",
  "-": "−",
};

/** The formula over the canonical factor values, before the rounding rule. */
function unroundedResult(question: Question): number {
  const value = evaluateExpression(
    question.formula,
    canonicalFactorValues(question.factors),
  );
  return Number(value.toFixed(UNROUNDED_RESULT_DECIMALS));
}

/** A question's answer, worked out from its formula and factors every time, so it can never disagree with them. */
export function computeAnswer(question: Question): number {
  return ROUNDING_FUNCTIONS[question.rounding](unroundedResult(question));
}

/** The formula with each factor's value substituted, in display glyphs, and the unrounded result. */
export function workedSolution(question: Question): string {
  const values = canonicalFactorValues(question.factors);
  const substituted = question.formula
    .replace(/\s+/g, "")
    .replace(FORMULA_TOKEN, (token) =>
      formatNumber(
        token in values ? values[token] : parseFloat(token),
        SHOWN_VALUE_DECIMALS,
      ),
    )
    .replace(
      FORMULA_OPERATOR,
      (operator) => ` ${DISPLAY_OPERATORS[operator]} `,
    );
  return `${substituted} = ${formatNumber(unroundedResult(question), SHOWN_RESULT_DECIMALS)}`;
}

/** A published set with every answer worked out, as the game plays it. */
export function withComputedAnswers(set: QuestionSet): LoadedQuestionSet {
  return {
    id: set.id,
    questions: set.questions.map((question) => ({
      ...question,
      answer: computeAnswer(question),
    })),
  };
}

/** The server has no such question set: none was published for that launch, so trying again won't help. */
export class QuestionSetNotFoundError extends Error {
  constructor(url: string) {
    super(`there is no question set at ${url}`);
    this.name = "QuestionSetNotFoundError";
  }
}

/** How long to wait before each further try at loading a question set. */
const RETRY_DELAYS_MS = [600, 1800];
/** A request the network has swallowed is given up on after this long, so it can be tried again. */
const REQUEST_TIMEOUT_MS = 10_000;

const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Fetches the question set at url and computes its answers. A phone's first
 * request often fails as its radio wakes up, so anything but a missing set
 * is tried three times over a few seconds. The document is trusted as it
 * arrives; its producer checked it against the schema. Throws
 * QuestionSetNotFoundError at once when there is none, and otherwise the
 * last try's error.
 */
export async function fetchQuestionSet(
  url: string,
  fetchImpl: typeof fetch = fetch,
): Promise<LoadedQuestionSet> {
  for (const delayMs of RETRY_DELAYS_MS) {
    try {
      return await requestQuestionSet(url, fetchImpl);
    } catch (error) {
      if (error instanceof QuestionSetNotFoundError) throw error;
      await wait(delayMs);
    }
  }
  return requestQuestionSet(url, fetchImpl);
}

async function requestQuestionSet(
  url: string,
  fetchImpl: typeof fetch,
): Promise<LoadedQuestionSet> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await readQuestionSet(
      url,
      await fetchImpl(url, { signal: abort.signal }),
    );
  } finally {
    clearTimeout(timer);
  }
}

async function readQuestionSet(
  url: string,
  response: Response,
): Promise<LoadedQuestionSet> {
  if (response.status === 404) throw new QuestionSetNotFoundError(url);
  if (!response.ok)
    throw new Error(`cannot load question set ${url}: HTTP ${response.status}`);
  const document = (await response.json()) as QuestionSet;
  return withComputedAnswers(document);
}
