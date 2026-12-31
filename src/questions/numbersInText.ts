/**
 * Finds the numbers a sentence gives away, so the schema can refuse a hint
 * that says what it shouldn't. Only the producer's checks use it.
 */

const NUMBER_WORDS: Record<string, number> = {
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  dozen: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};
const SCALES: Record<string, number> = {
  hundred: 100,
  thousand: 1e3,
  million: 1e6,
  billion: 1e9,
  trillion: 1e12,
};
const words = (record: Record<string, number>) => Object.keys(record).join("|");
/** Digits not part of a name, as in "IPv4" and "carbon-14", or a number word, with a scale after it if there is one. */
const NUMBER = new RegExp(
  `(?<![\\p{L}\\d.]|\\p{L}-)(\\d[\\d,]*(?:\\.\\d+)?|\\.\\d+)(?:[ -]?(${words(SCALES)})\\b|\\s?(%))?` +
    `|\\b(${words(NUMBER_WORDS)})(?:-(${words(NUMBER_WORDS)}))?(?: (${words(SCALES)}))?\\b`,
  "giu",
);

/**
 * Every number in the text, in digits or in words. "5.5 million" counts as
 * both 5.5 and 5,500,000 and "12%" as both 12 and 0.12, since a factor may
 * be kept either way. "One" is left out: it is mostly not a number.
 */
export function numbersInText(text: string): number[] {
  return [...text.matchAll(NUMBER)].flatMap((match) => {
    const [, digits, scale, percent, word, unitsWord, wordScale] = match;
    const value = digits
      ? parseFloat(digits.replaceAll(",", ""))
      : NUMBER_WORDS[word.toLowerCase()] +
        (unitsWord ? NUMBER_WORDS[unitsWord.toLowerCase()] : 0);
    const multiplier = SCALES[(scale ?? wordScale)?.toLowerCase()];
    if (multiplier) return [value, value * multiplier];
    return percent ? [value, value / 100] : [value];
  });
}

/** How near a number in a text has to be to a value to give it away: "150 million km" does for 149,597,870.7. */
const GIVEAWAY_SHARE = 0.01;

/** Whether the text says the value, or a round figure for it. */
export function textGivesAway(text: string, value: number): boolean {
  return numbersInText(text).some(
    (number) => Math.abs(number - value) <= Math.abs(value) * GIVEAWAY_SHARE,
  );
}
