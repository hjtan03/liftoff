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

Checked by the same test: no question id is used twice in any set. In 003 and from 071 on, the unrounded result also keeps clear of the point where the rounding would tip to the next whole number (by 0.5% of its value, or by 0.05 for results of 100 and more, where whole numbers sit closer together than that).

Because a guess is scored by its ratio to the answer, avoid questions whose answer is a calendar year or anything else where every sensible guess is within a few percent.
