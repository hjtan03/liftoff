# Job 5: tests

## Numbers

|                    | `main`                | This branch                        |
| ------------------ | --------------------- | ---------------------------------- |
| Unit and component | 255 tests in 16 files | 520 tests in 33 files, about 2 s   |
| End-to-end         | 15, in Chromium       | 64: 32 each in Chromium and WebKit |
| Lines covered      | 23.3%                 | 83.5%                              |
| Branches covered   | 28.4%                 | 76.6%                              |

The end-to-end run takes about 45 seconds here on 10 workers; CI has fewer, and runs the WebKit half on a Mac (why is at the end of `03-review.md`'s "Left alone"). One of the 64 is skipped: playing by keyboard alone, on the phone.

Lines covered by unit and component tests, by folder. `npm run test:coverage` prints every file.

| Folder            | `main` | Now  | What is left                                    |
| ----------------- | ------ | ---- | ----------------------------------------------- |
| `api/`            | 0%     | 100% |                                                 |
| `api/_lib/`       | 0%     | 95%  | two database failure paths                      |
| `src/` itself     | 18%    | 96%  | `main.tsx`, which the end-to-end tests run      |
| `src/api/`        | 99%    | 100% |                                                 |
| `src/calculator/` | 53%    | 100% |                                                 |
| `src/components/` | 0%     | 68%  | the scene's drawing, which needs a real browser |
| `src/expression/` | 100%   | 100% |                                                 |
| `src/game/`       | 97%    | 100% |                                                 |
| `src/pixel/`      | 6%     | 80%  | painting onto canvases, and the crowd's figures |
| `src/questions/`  | 90%    | 100% |                                                 |

## What is tested now

- **The rules:** both sides of every tier boundary; every day for four years, clock changes and a leap day included; damaged saves and other save versions.
- **With random inputs (fast-check):**
  - Fuel is the same for too high and too low by the same factor, and never falls as a guess gets closer from the same side.
  - The launch number never goes back or skips.
  - A run comes back the same from any point a player can reach.
  - The calculator never throws or stacks operators.
- **The API functions**, from request to response, over a stand-in for Supabase. The event names and length limits are checked against the migrations.
- **The scene's sums:** a burn never carries the rocket backwards, and the camera keeps it in the window all the way to Neptune.
- **The screens:** AskStage, RevealStage, Calculator, LaunchReport, Archive, CrashScreen, ads and tips, and App from loading to report.
- **In real browsers:** a reload mid-question, mid-burn, on a result and after finishing; the connection gone; the keyboard alone; reduced motion; the share button; a whole replay.

To see whether the tests notice mistakes, 26 were made on purpose, one at a time, in scratch copies. All 26 were caught.

## Bugs found

**None in the game** while writing these; the 15 in `03-review.md` had been fixed first, each with its own test where one was possible.

Two in the tests themselves:

- **A test of mine was flaky.** It assumed which of two guesses sent at once would be stored. It now accepts either, and the suite then ran 25 times without a failure.
- **The analytics end-to-end test** timed out once on a busy machine, because it sat through five burns. It now runs with reduced motion, and takes 2 to 4 seconds instead of 28.

## Not covered

- A real iPhone.
- Real Supabase. The stand-in follows the tables' primary keys and a copy of what `crowd_stats` works out, not the SQL itself.
- How the scene looks. That was compared by screenshot for this branch, but no test does it.

## New development dependencies

`@vitest/coverage-v8`, `@testing-library/react`, `jsdom` and `fast-check`. None reaches players.
