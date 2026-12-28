# Liftoff

A daily estimation game: five questions, one rocket.

## About

Every question is answered by reasoning from well-known, sourced constants, not trivia. The player works out a number and fires a rocket stage, and the closer the guess, the more fuel it burns; each stage burns in turn and carries the rocket further out, and how far into the solar system it gets is the score. Liftoff is a Vite + React + TypeScript single-page app, with a small API on Vercel and Supabase for crowd stats (docs/backend.md). Where it is going is in [docs/roadmap.md](docs/roadmap.md).

## Getting started

Needs Node 24 or newer.

```bash
npm install
npm run dev
```

Vite serves the game at `http://localhost:5173/`.

## Supported browsers

Safari and iOS 15.4, Chrome and Edge 111, Firefox 114, and anything newer. `build.target` in `vite.config.ts` lowers the syntax to match; a newer browser API or CSS feature needs a check, or a fallback, by hand.

## Development

```bash
npm run lint          # ESLint
npm run format:check  # Prettier; `npm run format` rewrites
npm test              # Vitest: the game logic
npm run build         # type-check with tsc, then bundle to dist/
npm run test:e2e      # Playwright: plays the built game in Chromium, and in WebKit as an iPhone (build first)
```

```
index.html                 page shell: metadata and fonts
src/main.tsx               mounts the app
src/App.tsx                the game phases and the calculator toggle
src/app.css                the stylesheet
src/errorReporting.ts      sends what breaks in the page to /api/error
src/animation.ts           frame tween and reduced-motion check
src/game/                  the rules: scoring, the journey, state, progress
src/questions/             the question-set contract: schema, schedule, source, producer check
src/expression/            the arithmetic evaluator shared by formulas and the calculator
src/calculator/            the pop-up calculator
src/components/            one component per screen piece
public/questions/          the published question sets, one JSON document each
src/api/                   the API contract and its rules as pure functions
api/                       Vercel functions: guess, crowd, event, error
supabase/migrations/       the database schema
e2e/                       Playwright play-through
docs/                      roadmap, how questions work, backend, analytics, tips and ads
.github/workflows/ci.yml   checks on every PR and on main
```

Unit tests sit beside the module they test, as `*.test.ts`.

## Deployment

Vercel deploys the site through its GitHub integration: every pull request gets a preview URL, and a push to `main` deploys to production. The project uses Vercel's Vite preset (build command `npm run build`, output directory `dist`). CI in `.github/workflows/ci.yml` only checks; it does not deploy.

## Contributing

Branch from `main` and open a pull request. CI runs the formatter, the linter, the unit tests, the build, and the end-to-end play-through, and all of them have to pass. A new question follows [docs/questions.md](docs/questions.md).
