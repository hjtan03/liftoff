/** Formats for display with en-US grouping; fraction digits default by magnitude. */
export function formatNumber(
  value: number,
  maximumFractionDigits?: number,
): string {
  const digits = maximumFractionDigits ?? defaultFractionDigits(value);
  return value.toLocaleString("en-US", { maximumFractionDigits: digits });
}

function defaultFractionDigits(value: number): number {
  const magnitude = Math.abs(value);
  if (magnitude < 10) return 2;
  if (magnitude < 1000) return 1;
  return 0;
}

const POSITIVE_NUMBER_WITH_SUFFIX = /^(\d*\.?\d+)(k|m|b)?$/;
/**
 * One comma that can't be separating thousands, because three digits don't
 * follow it or only a zero comes before it: a decimal comma. In much of the
 * world it is the only decimal key on a phone's number pad.
 */
const DECIMAL_COMMA = /^(?:0?,\d+|\d+,(?:\d{1,2}|\d{4,}))(?=[kmb]?$)/;
const SUFFIX_MULTIPLIERS: Record<string, number> = { k: 1e3, m: 1e6, b: 1e9 };

/**
 * Reads a positive number typed by the player: digits, an optional decimal
 * point, an optional k/m/b suffix. Whitespace and thousands separators are
 * ignored, and 4,2 is read as 4.2. Returns NaN for anything else, including
 * negatives, exponent notation and a number too long to hold.
 */
export function parseNumberInput(text: string): number {
  const compact = text
    .trim()
    .toLowerCase()
    .replace(/[\s_]/g, "")
    .replace(DECIMAL_COMMA, (found) => found.replace(",", "."))
    .replace(/,/g, "");
  const match = POSITIVE_NUMBER_WITH_SUFFIX.exec(compact);
  if (!match) return NaN;
  const [, digits, suffix] = match;
  const multiplier = suffix ? SUFFIX_MULTIPLIERS[suffix] : 1;
  const value = parseFloat(digits) * multiplier;
  return Number.isFinite(value) ? value : NaN;
}

/** A number as plain digits, with neither separators nor an exponent, to twelve significant digits: what parseNumberInput and the calculator read back. */
export function plainDigits(value: number): string {
  return value.toLocaleString("en-US", {
    useGrouping: false,
    maximumSignificantDigits: 12,
  });
}
