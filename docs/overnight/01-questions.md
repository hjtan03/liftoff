# Job 1: questions

The dates below follow the relaunch: launch #001 is January 1, 2027, so set 100 plays on April 10. The set this job wrote as 070 is now 003 ([reset-2027.md](../reset-2027.md)).

## What changed

- **Sets 070 to 100**: 155 new questions in `public/questions/`. No question id, topic or headline constant repeats one from 001 to 069. Unit conversions and calendar constants (a gallon, 365 days) do come up again, because many estimates need them.
- **A missing set is no longer a raw error.** On a 404 for today's set the game shows "No launch today." with "Check back tomorrow" and a link to the archive. A replay of a launch that doesn't exist says so and links to the archive too.
- **A 14-day runway test** in `src/questions/sets.test.ts` fails when fewer than 14 days of sets are left after today.
- **A rounding-margin test** in the same file computes every answer in the sets this job wrote with `computeAnswer` and fails if the unrounded result is too close to a rounding boundary.
- `docs/questions.md` describes the runway, the no-launch card and the margin rule.

## What to know

- **CI starts failing on March 28, 2027** unless sets past 100 are added by then. That is the runway test doing its job, but it blocks every pull request until sets are added.
- **The 0.5% margin** is taken as 0.5% of the value for answers under 100. From 100 up that is impossible (0.5% of 200 is a whole unit), so the test asks for 0.05 of a unit instead.

## Sources

Every constant with an outside source was looked up, except the few listed below. The second pass found mistakes, now fixed:

| Set | Question            | Was                                   | Now                                           |
| --- | ------------------- | ------------------------------------- | --------------------------------------------- |
| 083 | The cosmic calendar | said Sagan himself used 13.8 bn years | today's age, in Sagan's calendar              |
| 085 | A TV for a year     | 17 cents a kWh                        | 18 cents, the 2026 average                    |
| 087 | Route 66            | "originally" 2,448 mi to Santa Monica | about 2,400 mi to Los Angeles                 |
| 090 | Miles driven        | 13,476 a year (an old figure)         | 13,735 (2024), asked per week                 |
| 094 | A photo print       | printers' dots per inch               | the print's pixels per inch                   |
| 094 | Old Faithful        | every 90 minutes                      | every 102 minutes (2025 median)               |
| 094 | New Horizons        | 5 billion km                          | 3 billion miles, as NASA puts it              |
| 096 | Trans-Siberian      | about six days                        | about seven days                              |
| 098 | DNA in a cell       | 6.2 billion rungs                     | about 6 billion, as the genome institute says |

Several attributions and two wordings were corrected as well (the snow ratio, curling, iron's expansion, nerve speed, the work week, crowd density, 1.5-tonne cars, the three-point arc).

Values that were confirmed, but not on a page of the source the question names:

- 074 bones (Gray's Anatomy), 088 king mattress (ISPA), 089 keg (Brewers Association), 091 and 088 ice density (CRC Handbook), 093 Secretariat (Churchill Downs), 098 balance beam (FIG), 099 cooling with height (ICAO), 073 piano keys, 078 commute (Census Bureau; 27.2 minutes in 2024).
- 077 YouTube's 500 hours a minute is widely repeated but dates from about 2019 to 2023.
- 088 the ocean's area: NOAA pages give about 360 million km², and the question says 361.

Not looked up: the 15 m speed-climbing wall (081).
