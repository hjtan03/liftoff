# Job 3: full review

Findings were written down before any fix. Line numbers are as of commit `a2705be`, where the review started. Each has a severity, a way it goes wrong, and, once dealt with, what was done.

The Safari crash on load, the missing retry and the blank page after a failed script are in [02-mobile-error.md](02-mobile-error.md).

## High

### 1. Flying today's launch again overwrites the first result

`src/components/Game.tsx:111-128`. The history is read once, when the page loads. "Fly it again" and a second finish record against that old copy, which doesn't have the first result, so the second one replaces it. A player who scored 2,000 and flies again knowing the answers shows 6,250 "flown on the day". `recordFinishedLaunch` is meant to keep the first.

### 2. A tab left open can wipe a newer day from the history

Same lines. The whole history is written back from the copy read at load. Finish yesterday's launch in a tab opened yesterday, after finishing today's in another, and today's result is gone and the streak broken.

### 3. A page left open shows yesterday's launch

`src/App.tsx:29`. The launch is decided once, when the page loads. Phones keep tabs alive for days, so a player who comes back in the morning sees yesterday's report, or yesterday's questions, until they think to refresh. After two days the server refuses the guesses (403), and the finish still counts for the streak.

### 4. A comma as the decimal point multiplies the guess by ten or more

`src/game/numbers.ts:29`. Every comma is dropped as a thousands separator. On an iPhone set to German, French, Spanish and so on, the number pad's only decimal key is a comma: 4,2 is read as 42.

## Medium

### 5. "Copy result" does nothing where the clipboard is missing

`src/components/LaunchReport.tsx:54`. `navigator.clipboard` doesn't exist in some in-app browsers or on plain http, so the click throws before the fallback is reached and the player sees nothing happen.

### 6. Enter on the calculator's Close and "Use as answer" buttons does something else

`src/calculator/Calculator.tsx:83-96`. Every Enter inside the calculator is taken as "=", so tabbing to Close or to "Use as answer" and pressing Enter works out the sum instead. AGENTS.md promises the whole launch plays from the keyboard.

### 7. Flying again compares the wrong guess with the crowd

`src/api/handlers.ts:236-240`. For a stage already recorded, the percentile is for the first guess, but the reveal prints it about the guess just made: first try exact, second try hopeless, "you were closer than 95% of them".

### 8. Sound can stay off after a phone call

`src/sound.ts:31`. iOS puts the audio in an "interrupted" state during a call or Siri. Only "suspended" is resumed, so the game is silent until a reload. The promise from `resume()` is also never caught.

### 9. The parked scene keeps a phone busy

`src/app.css:822`. Waiting on the pad with nothing happening uses about half of the main thread at a 4× slowdown (501 ms a second). The tanker's drive accounts for most of it: it slides by fractions of a pixel inside a very large SVG, so the browser rebuilds that layer 60 times a second. With the tanker still, it is 167 ms.

## Low

### 10. A number too long to hold loses the run

`src/game/numbers.ts:34`. A guess of 310 digits is read as Infinity and accepted. It saves as `null`, fails the check on the next load, and the whole run starts over.

### 11. The calculator hands over numbers the answer field can't read

`src/calculator/Calculator.tsx:156`, `src/calculator/keypad.ts:84`. From 1e21 up, and below 0.000001, `String(value)` gives "1e+21", which the answer field rejects, and which the calculator can't go on from either.

### 12. A damaged saved run can be finished with stages missing

`src/game/progress.ts:95-106`. A run saved as "done" with two results of five passes the check, shows a two-stage report, and goes into the history. Only a damaged or edited entry gets there.

### 13. The rules don't refuse a second fire or a skipped reveal

`src/game/state.ts:49-75`. `stage-fired` scores again during a reveal, and `next-stage` skips a stage being asked. React redraws between two clicks, so no way to reach this was found, but nothing in the rules stops it.

### 14. A guess fired as the page closes is lost

`src/api/client.ts:75`. The request has no `keepalive`, unlike the events, so firing and closing the tab drops the guess from the crowd. The run resumes with the stage revealed, so it is never sent again.

## Efficiency, measured

Chromium, 4× CPU slowdown, on the build from `main`.

| What                                     | Phone    | Desktop  | Verdict                    |
| ---------------------------------------- | -------- | -------- | -------------------------- |
| Idle on the pad, main thread busy        | 413 ms/s | 484 ms/s | finding 9                  |
| Idle on the pad, of that, script         | 22 ms/s  | 23 ms/s  | fine                       |
| Liftoff, middle frame                    | 17 ms    | 18 ms    | fine: 60 a second          |
| Liftoff, 95th percentile frame           | 33 ms    | 35 ms    | fine at this slowdown      |
| Painting the sky, one frame, no slowdown | 0.16 ms  | 0.35 ms  | fine: not worth optimizing |

The script is 98 kB gzipped, most of it React. The question sets are fetched once each, and no large asset is loaded by the game (`og.png`, 63 kB, is only for link previews).

## Security

- **No secret reaches the browser.** Neither Supabase nor its variables appear in the built script.
- **Input checks hold.** Bodies are checked by hand, player ids must be UUIDs, launches are limited to a day either side of today, and the score is always worked out on the server. The database calls take values as parameters.
- **The tables are shut** to everyone but the API's role: row-level security with no policies, and no grants to the public roles. The new `client_errors` table is the same.
- **No way to inject markup was found.** Question text, share text and notes are all drawn as text by React.
- **Anyone can still make up player ids and error reports.** The only limit is the firewall rule in the Vercel dashboard (300 requests a minute per address), which can't be checked from the code.

## Left alone, and why

- **A launch's answers are in the browser**, and `?launch=N&test` opens future sets: decided in `docs/backend.md`.
- **No Content-Security-Policy**: decided in `AGENTS.md`.
- **Two tabs share one saved run.** Typing in yesterday's tab can overwrite today's run in progress. After fix 3 that needs a half-flown run from yesterday and today's open side by side.
- **1,000 means a thousand**, even to someone who writes decimals with a comma. There is no telling which they meant.
- **"100% of them" can be 99.6%**, because shares are rounded.
- **A very long guess runs off the reveal's scale.** Guesses that long are not real ones.
- **`GET /api/crowd` is never cached** and makes five queries. That is fine at this size, and the first thing to change if it ever isn't.
