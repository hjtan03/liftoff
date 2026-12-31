# Backend

How Liftoff's server side works: what it does, what it deliberately does not do, and the contract between the game and the API.

## The model: answers live on the client

Liftoff follows the Wordle model. The game fetches each launch's question set as a static file, computes every answer in the browser, and scores guesses itself. Anyone who opens devtools can see today's answers, and anyone who changes the number in the URL can see a future set. That is accepted: cheating only spoils the game for the cheater, and it keeps the game fast and playable when the API is down.

What this rules out for now: trustworthy leaderboards, and any reward that a fake result could farm. If we want those later, the server would have to hold the factor values and formula and reveal them only after a guess, which changes the question format.

## What the server does

The server exists mainly for one thing a static site cannot do: **the crowd**. It

1. records each player's guess for each stage,
2. recomputes hit, exact and points from the question itself, so a faked client result cannot pollute the shared numbers, and
3. returns crowd stats for that stage.

It also keeps what players do, for the analytics, and the errors their pages hit.

Streaks and resume-on-refresh stay in the browser (localStorage). Syncing them across devices is a later step.

## Architecture

| Piece     | Where                                                                               |
| --------- | ----------------------------------------------------------------------------------- |
| Game      | Vercel, static build of the Vite app                                                |
| API       | Vercel functions in `api/`, same origin as the game (`/api/*`)                      |
| Database  | Supabase Postgres: `players`, `guesses`, `events`, `client_errors`, `crowd_stats()` |
| Questions | `public/questions/NNN.json` in this repo, one file per launch                       |
| Schema    | `supabase/migrations/`                                                              |

Environment variables, set in Vercel for Production and Preview:

| Name                  | Value                                   |
| --------------------- | --------------------------------------- |
| `SUPABASE_URL`        | the Supabase project URL                |
| `SUPABASE_SECRET_KEY` | the Supabase secret key (`sb_secret_…`) |

Never prefix these with `VITE_`. Vite bundles every `VITE_*` variable into the JavaScript it ships to players.

## Launch numbers

A launch is one day's set of five questions.

- `launch = daysBetween(FIRST_LAUNCH_DATE, easternDate) + 1`, where `easternDate` is the calendar date in `America/New_York`. Every player rolls over to the next launch at the same moment, midnight Eastern (daylight saving included), and the API computes the same number as the game.
- `FIRST_LAUNCH_DATE`, `LAUNCH_TIME_ZONE` and `launchNumberAt` live in `src/questions/schedule.ts`; the API imports them rather than repeating the date. Launch #001 is **Friday, January 1, 2027**. Changing the date now renumbers every puzzle players have played. Before that date the game shows a countdown. `?launch=N` replays a past launch from the archive without recording guesses; a future launch needs `?launch=N&test`, for checking a set on a preview.
- The game fetches `/questions/NNN.json`, where `NNN` is the zero-padded launch number. The set's `id` equals the file name, which a test already enforces.

## Scoring

The rules live in one place, `src/game/scoring.ts`, and both the game and the API import them. A guess earns `round(1000 × e^(−|ln(guess ÷ answer)| ÷ 0.6))` points, so 2× too high and 2× too low score the same and every guess earns something: about 850 at 10% off, 500 at 50%, 300 at 2×, 20 at 10×. An exact guess (`Math.round(guess) === answer`) earns the whole 1,250. The tier only names the closeness: Docked (exact), Moonshot (within 10%), Orbit (within 50%), Suborbital (within 3×), Scrubbed (further); `hit` is anything but Scrubbed. Answers come from the question's formula over its factors (`computeAnswer` in `src/questions/source.ts`).

A hint taken before firing keeps a share of the fuel: `term` 85%, `numbers` 60%, `setup` 50%. The shares multiply, and the result is rounded once. With `numbers` or `setup` an exact answer has no bonus, so it starts from 1,000. The tier and `hit` depend on closeness alone. A guess sent with a faked list of hints only changes that player's own row.

Until 2026-11-03 the player also chose a confidence band (`lock` ±5%, `solid` ±20%, `rough` 2×) and a miss outside it scored 0; rows from then keep their `band`.

## API

The player is anonymous: a UUID the client generates once, keeps in localStorage, and sends as the `X-Player-Id` header. There are no accounts.

### `POST /api/guess`

Records one stage and returns the crowd for it.

Request:

```json
{
  "launch": 1,
  "stage": 1,
  "guess": 184,
  "hints": ["term"]
}
```

`hints` lists the hints taken before firing: `term`, `numbers`, `setup`. Leaving it out means none, which is what pages from before there were hints do.

A `band` or `assumptions` field, which older pages sent, is ignored.

The API:

1. validates the body: `launch` within ±1 of today's Eastern launch (a run started just before midnight, or a device clock running a little fast, still records; playing far ahead does not); `stage` 1–5; `guess` finite, above 0 and below 1e15; `hints`, if sent, a list of known kinds;
2. loads `public/questions/NNN.json`, takes question `stage`, and computes the answer;
3. scores the guess, less what the hints cost, with `scoreGuess` from `src/game/scoring.ts` and computes `log_error = |ln(guess / answer)|`;
4. upserts the player, inserts the guess, and calls `crowd_stats(launch, stage, log_error)`, with no log error for a guess made with a hint.

Response `200`:

```json
{
  "hit": true,
  "exact": true,
  "points": 1063,
  "crowd": {
    "players": 1342,
    "unhintedPlayers": 1100,
    "closeShare": 0.21,
    "percentile": null
  }
}
```

- `players`: everyone who flew this stage. `unhintedPlayers`: how many of them took no hint. A hint makes a close guess easier, so the two figures below are about those players alone.
- `closeShare`: the share of the players without hints who got it exactly or within 10% (`log_error ≤ ln 1.1`); 0 when there are none, and the game then leaves it out. This is the "21% of 1,100 players without hints got within 10%" line.
- `percentile`: the share of the players without hints whose guess was further off than this one; `null` for a guess made with a hint.
- `crowd` includes this guess.

Errors: `400` for an invalid body or missing `X-Player-Id`; `403` for a launch outside the ±1 window; `404` when no set exists for the launch; `409` when this player already submitted this stage, with the stored result and current crowd in the body so the client can recover. The crowd’s `percentile` there is for the guess just sent, which is the one the reveal shows, not the stored one.

### `GET /api/crowd?launch=1`

Crowd stats for every stage of a launch, without a player's percentile. The client uses it when a run is restored after a reload, and for replays from the archive.

```json
{
  "launch": 1,
  "stages": [
    {
      "stage": 1,
      "players": 1342,
      "unhintedPlayers": 1100,
      "closeShare": 0.21
    }
  ]
}
```

### `POST /api/event`

One thing the game saw a player do, for the analytics: `{ "launch": 11, "name": "result_shared" }` with the same `X-Player-Id` header. `name` is one of `launch_opened`, `replay_opened`, `launch_finished`, `replay_finished`, `result_shared`, `calculator_used`, `notes_used` (`EVENT_NAMES` in `src/api/contract.ts`). Each is kept once per player per launch, so a refresh or a second share doesn't count twice. Answers `{ "recorded": true }`; `400` for a bad body or player id, `403` for a launch that hasn't started. The game sends these fire-and-forget (`trackEvent` in `src/api/client.ts`) and never waits on them.

### `POST /api/error`

An error a player's page hit: `{ "message", "stack", "route", "userAgent", "appVersion" }`, all text (`ClientErrorReport` in `src/api/contract.ts`). Only `message` has to say something. Every field is cut to its limit in `CLIENT_ERROR_LIMITS` and stored in `client_errors`. There is no player id, so a report can't be tied to anyone's guesses. Answers `{ "recorded": true }`, or `400` for a bad body. The game sends these fire-and-forget (`src/errorReporting.ts`), at most five a page load. Query 8 in `docs/analytics.sql` reads them.

## Rate limiting

The API has no rate limit of its own, and anyone can make up player ids. A
Vercel Firewall rule caps requests per IP: Project → Firewall → Configure →
New Rule, If _Request Path_ _starts with_ `/api/`, Then _Rate Limit_, Fixed
Window, 60 s, 300 requests, keyed by IP, action 429. A full launch makes
about 15 API calls, and 300 a minute leaves room for a classroom sharing
one IP. The Hobby plan allows one rate-limit rule per project.

## Analytics

Traffic (visitors, page views, referrers, countries, devices) is Vercel Web Analytics, from `<Analytics />` in `src/main.tsx`; enable it once in the project's Analytics tab. The Hobby plan counts page views only, up to 50,000 a month, and keeps a month of history.

What players do is in Supabase: `guesses` for every stage of today's launch, and `events` for the rest. The queries in `docs/analytics.sql` turn them into the daily funnel (opened, played, finished, shared), new and returning players, next-day and within-a-week retention, the hardest questions, scores per launch, and calculator, scratch pad and archive use. Paste them into the SQL Editor and save each as a snippet.

## Database

The schema is `supabase/migrations/20261015000000_init.sql`, changed by `20261103000000_scoring_by_closeness.sql` (`band` optional, `crowd_stats` reporting `closeShare`), `20261103010000_events.sql` (the `events` table), `20261228000000_client_errors.sql` (the `client_errors` table) and `20261231000000_hints.sql` (`guesses.hints`, and `crowd_stats` comparing players without hints):

- `players`: one row per anonymous player ID.
- `guesses`: one row per player per launch per stage, with the primary key `(player_id, launch, stage)` enforcing one submission. `hit`, `exact` and `points` are whatever the API computed; `hints` is the hints taken, `{}` for none.
- `events`: one row per player per launch per event.
- `client_errors`: one row per reported error, with no player id.
- `crowd_stats(launch, stage, log_error)`: one aggregate query over `guesses`, returning the `crowd` object above.

Row Level Security is on with no policies, and the public roles have no grants on the tables or the function. Only the API, using the secret key, can read or write.

New schema changes are new files in `supabase/migrations/`, reviewed in a pull request and then run in the Supabase SQL Editor.

## Code layout

| Path                                                           | What it is                                                                                              |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `src/api/contract.ts`                                          | Request and response types. The game imports these when it calls the API.                               |
| `src/api/handlers.ts`                                          | The API's rules as pure functions (validation, launch window, scoring), unit-tested.                    |
| `api/guess.ts`, `api/crowd.ts`, `api/event.ts`, `api/error.ts` | The Vercel functions: thin adapters from a `Request` to the handlers.                                   |
| `api/_lib/`                                                    | The Supabase store and the question-set loader. Vercel makes no routes from a folder starting with `_`. |
| `vercel.json`                                                  | Bundles `public/questions/` with the functions so they can read the sets.                               |

**Imports on the API's path need a `.js` extension.** Vercel runs the functions as plain Node ES modules, which do not resolve `./file` to `./file.ts`; an extensionless relative import works in Vite and in tests and then crashes in production. `api/tsconfig.json` type-checks everything reachable from `api/` with Node's rules, so `npm run build` fails on a missing extension before it can ship. Write `import { x } from "./file.js"` in any module the API imports.

Running the functions locally needs the Vercel CLI: `npx vercel link`, `npx vercel env pull`, then `npx vercel dev`. Otherwise test on the preview deployment Vercel builds for every pull request.

## Who builds what

- **Game side:** launch rotation, resume and local streaks, question checks. The game records each revealed stage through `src/api/client.ts` and shows the crowd it returns; `GET /api/crowd` fills the crowd in again for a run restored after a reload, and for replays.
- **Server side:** the Supabase project, the migrations, the `api/` functions and their handlers, and the Vercel configuration.

## Open questions

- A crowd bonus (extra points when few players got within 10%) needs enough players to be fair, and with client-side scoring it only affects the player's own total. Decide when real numbers exist.
- Cross-device streaks need either accounts or a way to carry the player ID between devices.
