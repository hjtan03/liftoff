# How questions work

A question set is a JSON document the game fetches. The contract between whoever writes a document and the game is the schema in `src/questions/schema.ts`; the game imports only its types and trusts what it is served. Published sets live under `public/questions/`, one file per set, named by the set's id. A test checks every published file against the schema, so a document that breaks the contract fails CI before it ships.

Answers are never written down. Each question stores sourced factors and a formula over their keys, and the game computes the answer:

```json
{
  "id": "credit-cards-to-the-rim",
  "category": "Everyday",
  "prompt": "How many credit cards would you stack to reach the rim of a regulation basketball hoop?",
  "unit": "cards",
  "rounding": "ceil",
  "roundingNote": "You need to reach the rim (round up).",
  "factors": [
    {
      "key": "ft",
      "label": "Rim height",
      "unit": "ft",
      "value": 10,
      "source": "NBA / FIBA regulation"
    },
    {
      "key": "mm",
      "label": "Credit card thickness",
      "unit": "mm",
      "value": 0.76,
      "source": "ISO/IEC 7810 ID-1"
    }
  ],
  "formula": "ft * 304.8 / mm"
}
```

The formula is arithmetic over the factor keys and numbers: `+`, `-`, `*`, `/`, `^`, and parentheses. `rounding` is one of `round`, `ceil`, or `floor`, applied after the formula. The debrief shows the formula with the values filled in, so the player reads `10 × 304.8 ÷ 0.76 = 4,010.53`.

A set is an id and its questions. The id is the launch number the player sees:

```json
{ "id": "001", "questions": [] }
```

Launch 001 plays on the first launch date in `src/questions/schedule.ts`, and each day after it plays the next number, rolling over at midnight Eastern for every player. A set must therefore be published for every day: the producer's test fails when any number between 001 and the last published set is missing, and also when fewer than 14 days of sets remain after today, so CI warns two weeks ahead. If a day has no set all the same, the game says there is no launch today and points to the archive.

Rule for every question: each input is either a canonical, sourced constant or stated in the prompt. No pure-trivia numbers.

Rule for every question: it comes with hints, written by hand along with it (see [Hints](#hints)), and its prompt is one a typical adult reads once and understands. Explain or avoid jargon and unusual units.

Checked by the same test: every question has a `setup` hint, and no question id is used twice in any set. In 001 and from 070 on, the unrounded result also keeps clear of the point where the rounding would tip to the next whole number (by 0.5% of its value, or by 0.05 for results of 100 and more, where whole numbers sit closer together than that).

Because a guess is scored by its ratio to the answer, avoid questions whose answer is a calendar year or anything else where every sensible guess is within a few percent.

## Hints

A question offers up to three hints, each of which costs the player a share of the stage's fuel (`HINTS` in `src/game/scoring.ts`). They go in a `hints` object, and a test requires every published question to have at least the `setup` one:

```json
{
  "term": "The rim is the metal ring the ball drops through.",
  "numbers": {
    "factors": ["mm"],
    "conversions": ["1 foot = 304.8 mm"]
  },
  "setup": "Turn the rim's height into the same unit as a card's thickness, then divide the first by the second."
}
```

| Key       | Shown as | What it is                                                                                                                                                                                             | Fuel kept           |
| --------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------- |
| `term`    | Meaning  | Explains an unfamiliar word in plain language, without giving the number. Optional.                                                                                                                    | 85%                 |
| `numbers` | Numbers  | The uncommon constants. `factors` lists factor keys, shown with the factor's own label, value and unit so they can't drift; `conversions` holds text for constants written into the formula. Optional. | 60%, no exact bonus |
| `setup`   | Method   | Says in words how to work it out, with no values. Always there when a question has hints.                                                                                                              | 50%, no exact bonus |

The schema refuses a hint that names a factor the question doesn't have, a `term` or `setup` that says the answer or a factor the prompt doesn't state (a round figure for it counts too), and a `setup` with any number in digits. The game offers only the hints a question has.

What to write:

- `setup`, for every question: one or two short sentences saying which steps to take, in order. A player who reads it should know what to do but still have to find or guess the numbers. Don't use a symbol or a name the prompt hasn't explained.
- `term`, only when a typical American adult might not know a word or a unit in the prompt. Explain only words the prompt uses.
- `numbers`, only for constants that the prompt doesn't state and that aren't common knowledge. Leave out things like 24 hours in a day, 12 inches in a foot or 52 cards in a deck. Include conversions between metric and US units, and put the ones written into the formula under `conversions`.

Write each hint after reading the question and its formula, never from a template. Before publishing a batch, have someone who didn't write it read a sample and ask of each hint: does it give away too much, is it wrong, or is it useless? If more than 3 of 60 fail, check them all. What the first review found is in [hints-review.md](hints-review.md).

![The hints on a phone: offered, one taken, the reveal and the report](images/hints-phone.png)

## Seasonal questions

Players like a question that matches a holiday coming up, so this is a standing rule for every new batch:

1. **Start with the calendar.** List the US holidays and big cultural days in the batch's dates, and check each date: many move from year to year. Set N plays on the first launch date plus N − 1 days.
2. **Give each one or two themed questions**, on the day itself or up to two days before. The other questions stay general.
3. **Themed questions follow every other rule**: sourced constants, no repeated id or topic, the rounding margin. They must also still make sense in the archive months later, so name the day in the question ("For Pi Day you bake…") rather than saying "today" or "this weekend".
4. **If `FIRST_LAUNCH_DATE` changes, match the themed sets to their days again.** A test in `src/questions/sets.test.ts` holds the list below and fails until that is done; add each new themed set to it.

The next batch starts at set 101, on April 11, 2027. CI starts failing on March 28 if it isn't written by then.

| Set | Plays on    | Day                                  |
| --- | ----------- | ------------------------------------ |
| 001 | January 1   | New Year's Day                       |
| 002 | January 2   | the New Year (the Times Square ball) |
| 003 | January 3   | the New Year (resolutions)           |
| 033 | February 2  | Groundhog Day                        |
| 037 | February 6  | Lunar New Year                       |
| 045 | February 14 | Valentine's Day                      |
| 073 | March 14    | Pi Day                               |
| 076 | March 17    | St. Patrick's Day                    |
| 087 | March 28    | Easter                               |
| 091 | April 1     | April Fools' Day                     |

### Waiting for their season

These were taken out because they would have played at the wrong time of year. Use each in a set that plays in its season, then take it off this list.

**Thanksgiving, late November** (was in 034):

```json
{
  "id": "minutes-to-roast-a-turkey",
  "category": "Food",
  "prompt": "A common rule of thumb roasts a turkey 15 minutes per pound. How many minutes for a 16 lb bird?",
  "unit": "minutes",
  "rounding": "round",
  "roundingNote": "Exact count.",
  "factors": [
    {
      "key": "r",
      "label": "Roasting time",
      "unit": "min/lb",
      "value": 15,
      "source": "Given in the question"
    }
  ],
  "formula": "16 * r"
}
```

**The Perseid meteor shower, around August 12** (was in 089):

```json
{
  "id": "shooting-star",
  "category": "Space",
  "prompt": "A Perseid meteor hits the air at 59 km a second. How many milliseconds does it take to streak 80 km across the sky?",
  "unit": "ms",
  "rounding": "round",
  "roundingNote": "Rounded to the nearest millisecond.",
  "factors": [
    {
      "key": "v",
      "label": "Speed of a Perseid",
      "unit": "km/s",
      "value": 59,
      "source": "NASA Perseids Facts"
    }
  ],
  "formula": "80 / v * 1000"
}
```

**Winter, December to February** (was in 095):

```json
{
  "id": "space-heater-in-a-cold-month",
  "category": "Everyday",
  "prompt": "A 1,500 W space heater runs 8 hours a day for 30 days. How many kilowatt-hours does it use?",
  "unit": "kWh",
  "rounding": "round",
  "roundingNote": "Exact count.",
  "factors": [
    {
      "key": "w",
      "label": "Heater power",
      "unit": "W",
      "value": 1500,
      "source": "Given in the question"
    }
  ],
  "formula": "w * 8 * 30 / 1000"
}
```
