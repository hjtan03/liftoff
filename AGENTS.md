# Liftoff

A daily estimation game: five questions, each answered by reasoning from
sourced constants; the closer each guess, the more fuel for a rocket, and how
far into the solar system it flies is the score. A Vite + React + TypeScript
single-page app with a small crowd-stats API. Commands and layout are in README.md, and
how a launch flows through the code is in docs/architecture.md. Direction is in
docs/roadmap.md and how a question is defined in docs/questions.md;
documentation lands in docs/, and a superseded document goes to
docs/archive/.

## Conventions

- TypeScript strict. `tsc -b` runs inside `npm run build`, so a type error
  fails the build.
- The rules live in `src/game/` as pure functions with colocated unit
  tests. Components in `src/components/` render state and dispatch actions
  to the reducer in `src/game/state.ts`; they hold no rules of their own.
- Questions follow docs/questions.md: JSON documents under
  `public/questions/`, checked against `src/questions/schema.ts` by a test
  on the producer's side. The game fetches a set through
  `src/questions/source.ts`, trusts it, and computes every answer; an
  answer is never written down.
- Tests sit beside what they test. A component's test starts with
  `// @vitest-environment jsdom` and sets the page up with
  `src/testing/page.ts`. The API functions are tested from `api/_lib/`,
  because Vercel would deploy a test beside them as a function.
- Animations run through `src/animation.ts` on requestAnimationFrame and
  honour `prefers-reduced-motion`.
- One global stylesheet, `src/app.css`.
- ESLint (flat config with typescript-eslint, react-hooks, react-refresh)
  and Prettier with default settings are both gates.
- Playwright runs in Chromium and, as an iPhone, in WebKit, against the
  production build, so `npm run build` comes
  before `npm run test:e2e`. CI runs both on Linux.
- Vercel hosts the site from the domain root, so Vite `base` is `/`. Vercel
  builds every pull request as a preview and deploys `main` to production;
  CI only checks.

- The API lives in `api/` (Vercel functions) over pure handlers in
  `src/api/`; docs/backend.md has the contract. Every relative import
  reachable from `api/` names its `.js` file, because the functions run as
  plain Node ES modules; `api/tsconfig.json` enforces it in the build.

## Look and sound

- The name and the site's address (`https://dailyliftoff.app`) live in
  `src/brand.ts`; change them there, and in `index.html`'s title, canonical
  link and meta tags. The share text ends with the address so every shared
  result links back. `public/og.png` (1200 × 630) is the link preview card:
  the pad scene at dusk with the name; regenerate it if the scene changes.
- Pixel art is drawn in code: `src/pixel/sprites.ts` holds sprites as rows
  of palette characters and generates the spectators, planets and clouds;
  `src/pixel/Sprite.tsx` renders them as crisp SVG, `src/pixel/images.ts`
  paints the big ones once as images, and `src/pixel/sky.ts` paints the
  dithered sky onto a canvas. Sprite colors and the stylesheet
  tokens use the same values.
- One art pixel is a whole number of screen pixels: on the pad, the
  `--art-pixel-size` set in `src/app.css` (3 where the window is tall
  enough for the rocket to stand there whole, 2 on phones and shorter
  windows, 1 on the shortest), and in flight one fewer (down to 1), the
  camera pulling back a whole step as the rocket lifts off. Dithering stays crisp at both; never
  rest the scene at a fraction. The one exception is the camera pulling
  back over the whole route at the end of a launch, which no whole number
  fits; the sky canvas is repainted at that zoom rather than scaled.
- Two pixel faces: Jersey 15 for headings, numbers and buttons, DotGothic16
  for reading. Both have one weight, so nothing is set bold. Small labels
  are tracked capitals; panels are deep violet-navy with a thin light edge.
- Every screen sits in one full-window scene at dusk,
  `src/components/MissionScene.tsx`: the dithered sky painted by
  `src/pixel/sky.ts`, pink at the horizon through violet into starry space,
  with the life drifting over the pad (`src/components/Sky.tsx`); the
  launch pad (`src/components/PadScene.tsx`) inside its launch site
  (`src/components/LaunchSite.tsx`), standing on the soil under the band
  that holds the controls; the heads-up bar from
  `src/components/Shell.tsx` across the top, and the cards over the sky.
  Screens between launches show the rocket waiting on the pad.
- Sound is synthesized in `src/sound.ts` (Web Audio, no files), quiet, and
  only ever starts from a player's action. The switch in the heads-up bar
  mutes it and is remembered.
- The rocket stands fully built on the pad: a capsule and one stage per
  question, drawn finely enough in `src/pixel/rocket.ts` to hold up close,
  beside the service tower, with a crowd of small spectators behind a rope
  to the side that waits, cheers it off, or puts its hands on its head at a
  scrub. Every reveal burns the lowest
  stage, and the rocket flies on along one long route,
  `src/pixel/arc.ts`: straight up through the cloud bank, then a gravity
  turn to the right, the planets big beside it on the outside of the bend.
  Where it rests is `routePosition` of the fuel revealed so far, from
  `src/game/journey.ts`, on the same curve as the final score; only a
  perfect launch reaches Neptune. A hit's burn travels further the more
  fuel it carries, its plume bending with the arc, and the spent stage
  tumbles away at the end. The first burn off the pad is liftoff, with no
  countdown: a flash, a shaking camera, and a bank of smoke rolling out
  from the flame trench until it spans the screen, lit pink by the engine;
  the rocket climbs out of it, and the camera pulls back to flight scale as
  it does. A scrub coughs, lurches, and drops its stage scorched. Only
  then does the result come up. The camera rides with the rocket between
  questions, a ruler down the side shows how far along the route it is,
  and once the launch is over the camera pulls back over the whole route
  from the pad to where the rocket got to, and the report comes up over
  it. The rocket is derived from the run, never stored, so a refresh shows
  it where it was. Spectators come from `spectator(look, pose, frame)`.
  Reduced motion skips the burns and the pull-back.
  `src/pixel/burn.ts` says where everything is at each moment of a burn and
  `src/pixel/camera.ts` where the camera stands; both only compute, and
  `MissionScene.tsx` draws.
- Scoring is by closeness alone (`src/game/scoring.ts`): fuel falls off
  smoothly with |ln(guess ÷ answer)|, so every guess earns some, and an exact
  answer earns the whole 1,250. Tiers name how close it was, for the verdict
  and the grid: Docked (exact), Moonshot (within 10%), Orbit (within 50%),
  Suborbital (within 3×), Scrubbed (further).
- Hints are optional and cost fuel (`HINTS` in `src/game/scoring.ts`): Meaning
  keeps 85%, Numbers 60% and Method 50%, the shares multiply, and the last two
  give up the exact bonus. They never change the tier. The Hint button opens
  `src/components/HintPanel.tsx` under the question; a hint taken is saved at
  once, stays up until the stage is fired, and puts 💡 after the stage's emoji
  in every grid (`emojiGrid`).
- A stage fires straight from the answer bar. The scratch pad is free text
  kept with the stage and shown again in the debrief; the calculator hands
  its value to the answer with "Use as answer", and only takes keys while
  focus is inside it.
- The whole launch plays from the keyboard: the answer field takes focus as
  each stage comes up (with a mouse, not on touch screens), Enter fires, and
  Enter on the result goes on.

## Safety

- `CrashScreen` (`src/main.tsx`) catches anything that throws while
  drawing and offers Reload or Start the run over, which forgets only runs
  in progress, never history or streaks.
- What breaks in a player's page is sent to `POST /api/error`
  (`src/errorReporting.ts`): uncaught errors, unhandled rejections, the
  crash screen's errors, and a question set that never loaded.
- The scene draws nothing until its styles have arrived: Safari applies none
  while any stylesheet in the head is still loading, and reads the art pixel
  as 0. Nothing in the head may hold up the page's styles, which is why
  `index.html` loads the fonts as it does.
- Everything read back from localStorage is checked before use (saved runs
  stage by stage, the history, the player id); what fails the check is
  dropped, not trusted.
- `vercel.json` sets security headers on every response. There is no
  Content-Security-Policy: Google Fonts, Vercel Analytics and, later,
  AdSense would all need allowing, and AdSense's list changes.
- Abuse of `/api/*` is limited by a Vercel Firewall rate-limit rule, set in
  the dashboard rather than in code (docs/backend.md).

## Tips and ads

Both are off until environment variables turn them on (docs/monetization.md,
`src/monetization.ts`). Ads only ever go below the flight report and the
archive. The privacy policy is the static `public/privacy.html`; update it
whenever what the game stores or sends changes.

## Analytics

Vercel Web Analytics (`<Analytics />` in `src/main.tsx`) counts visits and
where they come from. Game events go to `/api/event` through `trackEvent`,
fire-and-forget, once per player per launch; the names are `EVENT_NAMES` in
`src/api/contract.ts`, and a new one needs the check constraint in a new
migration too. `docs/analytics.sql` holds the queries that read them.

## Progress

The run in progress and the history of finished launches live in
localStorage (`src/game/progress.ts`, read and written through
`src/browserStorage.ts`, which never throws). A refresh resumes today's run;
a saved run from another launch or in an unknown shape is ignored. Every
save's key starts with `liftoff.2027.`, because saves go by launch number and
the numbering started over on January 1, 2027; if it ever does again, change
the prefix. Saves from before are deleted as the page loads. The sound switch
(`liftoff.sound`) and the player id (`liftoff.playerId`) don't depend on the
numbering and keep their keys. Streaks
count consecutive finished launches and survive until a whole launch is
missed.

The address picks the screen (`src/route.ts`): no query plays today's
launch; `?archive` lists past launches, opening on day 2; `?launch=N` replays
a past launch. A replay keeps its own run under
`liftoff.2027.archive.NNN`, never touches today's run or the history, never
posts guesses, and shows the crowd from its launch day. Future launches stay shut unless the address adds
`&test` (or the first launch hasn't happened yet), for checking a set on a
preview.

## The crowd

Each revealed stage is posted to `/api/guess` through `src/api/client.ts`,
and the reveal shows the crowd the server returns: how the players who took
no hint did. Every client call
degrades to "no crowd line" rather than an error, because the game scores
itself and must play without the server. `npm run dev` and the Playwright
preview do not run the API; the play-through stubs `/api/guess` where it
checks the crowd line.
