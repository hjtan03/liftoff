# Job 3: full review

Findings 1 to 14 were written down before any fix; 15 turned up while fixing 11. Line numbers are as of commit "page: recover when the game's script or stylesheet doesn't load", where the review started. **All 15 are fixed**, each in its own commit or with the one it belongs to.

The Safari crash on load, the missing retry and the blank page after a failed script are in [02-mobile-error.md](02-mobile-error.md).

## High

### 1. Flying today's launch again overwrites the first result

`src/components/Game.tsx:111-128`. The history is read once, when the page loads. "Fly it again" and a second finish record against that old copy, which doesn't have the first result, so the second one replaces it. A player who scored 2,000 and flies again knowing the answers shows 6,250 "flown on the day". `recordFinishedLaunch` is meant to keep the first.

**Fixed:** `recordFinishedLaunch` now runs on the history as saved at that moment. Tested in the play-through.

### 2. A tab left open can wipe a newer day from the history

Same lines. The whole history is written back from the copy read at load. Finish yesterday's launch in a tab opened yesterday, after finishing today's in another, and today's result is gone and the streak broken.

**Fixed:** by the same change and test.

### 3. A page left open shows yesterday's launch

`src/App.tsx:29`. The launch is decided once, when the page loads. Phones keep tabs alive for days, so a player who comes back in the morning sees yesterday's report, or yesterday's questions, until they think to refresh. After two days the server refuses the guesses (403), and the finish still counts for the streak.

**Fixed:** looking at the page again after the day has changed loads the new launch. A run under way at midnight can still be finished the next day, as the server allows. Unit tests and a play-through test. A page kept in view through midnight stays as it is until it is next left and returned to.

### 4. A comma as the decimal point multiplies the guess by ten or more

`src/game/numbers.ts:29`. Every comma is dropped as a thousands separator. On an iPhone set to German, French, Spanish and so on, the number pad's only decimal key is a comma: 4,2 is read as 42.

**Fixed:** a comma counts as the decimal point where it can't be separating thousands. Unit tests.

## Medium

### 5. "Copy result" does nothing where the clipboard is missing

`src/components/LaunchReport.tsx:54`. `navigator.clipboard` doesn't exist in some in-app browsers or on plain http, so the click throws before the fallback is reached and the player sees nothing happen.

**Fixed:** the fallback covers a missing clipboard, and tries the older way of copying before asking the player to. Play-through test.

### 6. Enter on the calculator's Close and "Use as answer" buttons does something else

`src/calculator/Calculator.tsx:83-96`. Every Enter inside the calculator is taken as "=", so tabbing to Close or to "Use as answer" and pressing Enter works out the sum instead. AGENTS.md promises the whole launch plays from the keyboard.

**Fixed:** those two buttons keep their Enter. Play-through test.

### 7. Flying again compares the wrong guess with the crowd

`src/api/handlers.ts:236-240`. For a stage already recorded, the percentile is for the first guess, but the reveal prints it about the guess just made: first try exact, second try hopeless, "you were closer than 95% of them".

**Fixed:** the percentile is for the guess just sent. The stored result is still returned as before. Unit test.

### 8. Sound can stay off after a phone call

`src/sound.ts:31`. iOS puts the audio in an "interrupted" state during a call or Siri. Only "suspended" is resumed, so the game is silent until a reload. The promise from `resume()` is also never caught.

**Fixed:** anything but a running context is resumed, and a refusal is ignored. Unit tests with Web Audio faked; not tried on a phone.

### 9. The parked scene keeps a phone busy

`src/app.css:822`. Waiting on the pad with nothing happening uses about half of the main thread at a 4× slowdown (501 ms a second). The tanker's drive accounts for most of it: it slides by fractions of a pixel inside a very large SVG, so the browser rebuilds that layer 60 times a second. With the tanker still, it is 167 ms.

**Fixed:** the tanker moves one whole art pixel at a time, along the same path in the same time. Idle work fell from 488-530 to 342-393 ms a second over two runs of each build, about 30%.

## Low

### 10. A number too long to hold loses the run

`src/game/numbers.ts:34`. A guess of 310 digits is read as Infinity and accepted. It saves as `null`, fails the check on the next load, and the whole run starts over.

**Fixed:** such a number is refused like any other text that isn't one. Unit test.

### 11. The calculator hands over numbers the answer field can't read

`src/calculator/Calculator.tsx:156`, `src/calculator/keypad.ts:84`. From 1e21 up, and below 0.000001, `String(value)` gives "1e+21", which the answer field rejects, and which the calculator can't go on from either.

**Fixed:** both write plain digits. Unit tests.

### 12. A damaged saved run can be finished with stages missing

`src/game/progress.ts:95-106`. A run saved as "done" with two results of five passes the check, shows a two-stage report, and goes into the history. Only a damaged or edited entry gets there.

**Fixed:** the number of results has to match how far the run says it got. Unit tests.

### 13. The rules don't refuse a second fire or a skipped reveal

`src/game/state.ts:49-75`. `stage-fired` scores again during a reveal, and `next-stage` skips a stage being asked. React redraws between two clicks, so no way to reach this was found, but nothing in the rules stops it.

**Fixed:** the rules ignore both. Unit tests.

### 14. A guess fired as the page closes is lost

`src/api/client.ts:75`. The request has no `keepalive`, unlike the events, so firing and closing the tab drops the guess from the crowd. The run resumes with the stage revealed, so it is never sent again.

**Fixed:** the request outlives the page. Unit test.

### 15. The calculator can stack two operators

`src/calculator/keypad.ts:69`. After a times sign and a minus, pressing plus replaces only the minus, leaving "5×+", which can't be worked out.

**Fixed:** with finding 11, by replacing all the operators at the end. Unit test.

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
- **The flight report took gigabytes in WebKit, and players were affected.** A player's iPhone crashed on the report after a flight past Jupiter (November 29), and the page crashed again on every reload. When the camera pulled back, the world was CSS-scaled from its full size of about 40,000 × 22,500 CSS pixels. **Fixed** after the review: each layer now draws at the camera's zoom and the soil only on screen (1,205 × 463 drawn at the Neptune overview), and a launch already finished opens on its report without the pull-back. Measured again on Linux below: it no longer crashes and every test passes, so CI runs WebKit on Linux.

### The flight report's memory in WebKit on Linux

Measured December 29 in Playwright's Linux image (v1.64.1), as an iPhone 13, in a container held to 2.4 GB. Each figure is the most memory WebKit's page process held during one launch, from the pad to the report. The runs that survived include a reload of the report.

| Launch                                     | Before the fix (`b70aa7b`) | With the fix (`837fdf4`) |
| ------------------------------------------ | -------------------------- | ------------------------ |
| Exact answers to Neptune                   | Crashed at 2,269 MB        | 863, 864 and 864 MB      |
| The same, with motion reduced              | Crashed at 2,336 MB        | 650 MB                   |
| 400 every time to the Moon, motion reduced | Crashed at 2,290 MB        | 676 MB                   |

- The crashes are at the container's limit, so those figures are a floor. A second launch to Neptune before the fix ran the container out of memory too, and took the measuring script with it.
- With the fix the report takes no more than the rest of the launch: on the way to Neptune the flight reached 840 to 864 MB, the report 816 to 859, and the report after a reload 848 to 864.
- A blank page takes 299 MB here and the pad alone 519 to 681, so no change to the report could bring a launch under 500.
- The WebKit end-to-end tests were also tried once in the same container, two at a time as in CI: 31 passed, 1 skipped as usual, and nothing ran out of memory. The two pages together held 1,733 MB at most.
- **CI's WebKit run guards the fix:** going back to CSS-scaling the world would crash that job again.

## Does it still look the same?

Yes. Eight moments (the pad, liftoff, mid-flight, the reveal, a scrub, a later burn, the pull-back, the report) were captured on a phone and a desktop window, before and after, with the clock stepped by hand. All eight phone shots are identical to the pixel. Two desktop shots differ by about 40 pixels out of 1.3 million, and the untouched build differs from itself by as much.
