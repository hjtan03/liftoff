import { formatNumber, plainDigits } from "../game/numbers";
import { evaluateExpression } from "../expression/evaluate";

export type CalculatorState =
  | { status: "editing"; expression: string }
  | { status: "result"; expression: string; evaluatedExpression: string }
  | { status: "error"; expression: string };

export const INITIAL_CALCULATOR_STATE: CalculatorState = {
  status: "editing",
  expression: "",
};

const MAX_EXPRESSION_LENGTH = 64;
const OPERATOR_KEYS = /^[+×÷−]$/;
const TRAILING_OPERATORS = /[+×÷−]+$/;
const OPERATOR_PAST_FIRST_CHARACTER = /[+×÷−]/;
const NUMBER_BOUNDARY = /[+×÷−()]/;
const PREVIEW_DECIMALS = 6;
/** The keypad has no way to type a name, so it evaluates with no variables. */
const NO_VARIABLES = {};

/** What the calculator's main line shows. */
export function calculatorDisplayText(state: CalculatorState): string {
  return state.expression || "0";
}

/**
 * The number the calculator shows or would show on =, rounded to 12
 * significant digits as = rounds it; null for an empty, unfinished or
 * non-positive expression, which can't be an answer.
 */
export function calculatorValue(state: CalculatorState): number | null {
  if (state.status === "error" || !state.expression) return null;
  try {
    const value = Number(
      evaluateExpression(state.expression, NO_VARIABLES).toPrecision(12),
    );
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

/** The small line above it: what was worked out, or what = would give so far. */
export function calculatorHistoryText(state: CalculatorState): string {
  if (state.status === "result") return `${state.evaluatedExpression} =`;
  if (state.status === "error") return "Check the expression";
  if (!OPERATOR_PAST_FIRST_CHARACTER.test(state.expression.slice(1))) return "";
  try {
    return `= ${formatNumber(evaluateExpression(state.expression, NO_VARIABLES), PREVIEW_DECIMALS)}`;
  } catch {
    return "";
  }
}

/** Keys are the keypad glyphs: digits, ".", "(", ")", "+", "−", "×", "÷", "=", "⌫", "C". */
export function pressCalculatorKey(
  state: CalculatorState,
  key: string,
): CalculatorState {
  if (key === "C") return INITIAL_CALCULATOR_STATE;
  if (key === "⌫") {
    if (state.status === "result") return INITIAL_CALCULATOR_STATE;
    return { status: "editing", expression: state.expression.slice(0, -1) };
  }
  if (key === "=") return evaluate(state);
  const isOperator = OPERATOR_KEYS.test(key);
  let expression =
    state.status === "result" && !isOperator ? "" : state.expression;
  // A new operator replaces what it follows, except that a minus after another operator makes the next number negative.
  if (isOperator && key !== "−")
    expression = expression.replace(TRAILING_OPERATORS, "");
  if (key === ".") {
    const currentNumber = expression.split(NUMBER_BOUNDARY).pop() ?? "";
    if (currentNumber.includes(".")) return { status: "editing", expression };
    if (!currentNumber) expression += "0";
  }
  if (expression.length < MAX_EXPRESSION_LENGTH) expression += key;
  return { status: "editing", expression };
}

function evaluate(state: CalculatorState): CalculatorState {
  try {
    const value = evaluateExpression(state.expression, NO_VARIABLES);
    const expression = plainDigits(value).replace("-", "−");
    return {
      status: "result",
      expression,
      evaluatedExpression: state.expression,
    };
  } catch {
    return { status: "error", expression: state.expression };
  }
}
