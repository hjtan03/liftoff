# Architecture

How a day's launch gets from a question file to a player's flight report. The game runs in the browser and scores itself; the server only counts the crowd. Why it is split that way is in [backend.md](backend.md).

## A launch, step by step

1. **The questions are written.** One JSON file per launch, `public/questions/NNN.json`, holds the factors and a formula, never the answers ([questions.md](questions.md)). `src/questions/sets.test.ts` checks every file against `src/questions/schema.ts` in CI. The files deploy with the site.
2. **The page opens.** `index.html` loads `src/main.tsx`, which starts error reporting and mounts `src/App.tsx` inside `CrashScreen`.
3. **The address picks the screen.** `src/route.ts` turns the query and the clock into today's launch, a replay or the archive. Which launch is today's comes from `src/questions/schedule.ts`, in Eastern time.
4. **The set is fetched.** `src/questions/source.ts` gets the file, trying again if the network drops, and works out each answer with `src/expression/evaluate.ts`.
5. **The run is restored.** `src/components/Game.tsx` picks up a saved run through `src/game/progress.ts`, or starts a new one.
6. **The player fires a stage.** `AskStage.tsx` reads the guess with `src/game/numbers.ts`. The reducer in `src/game/state.ts` scores it with `src/game/scoring.ts`, and the run is saved. Before that they can take hints in `HintPanel.tsx`; each is saved as it is taken, so a refresh doesn't give its fuel back, and the score keeps only its share.
7. **The rocket burns.** `MissionScene.tsx` plays the burn. How far it flies comes from `src/game/journey.ts`; where everything is on each frame comes from `src/pixel/burn.ts` and `src/pixel/camera.ts`.
8. **The guess is recorded.** Meanwhile `src/api/client.ts` posts it to `/api/guess`, for today's launch only. `api/guess.ts` hands it to `src/api/handlers.ts`, which checks it, scores it again from the same question file with the same scoring code, stores it through `api/_lib/store.ts`, and answers with the crowd.
9. **The result comes up.** `RevealStage.tsx` shows the verdict, the working and the crowd. If the server didn't answer, only the crowd line is missing.
10. **The launch ends.** After the fifth stage `LaunchReport.tsx` shows the report and the share text. Today's finish goes into the history in localStorage, which the streak is counted from.

## What is stored where

| Where        | What                                                                                                           |
| ------------ | -------------------------------------------------------------------------------------------------------------- |
| localStorage | the run in progress, replays, finished launches, the sound switch, an anonymous player id                      |
| Supabase     | `players`, `guesses`, `events` (what players do) and `client_errors` (what broke), all written only by the API |

The run, the replays and the finished launches are saved by launch number, under keys that start with `liftoff.2027.` since the numbering started over. `src/main.tsx` deletes the ones from before as the page loads.

## Shared by the game and the server

`src/api/contract.ts`, `src/game/scoring.ts`, and the question code in `src/questions/` and `src/expression/` run in both places, so the two can't disagree about a score. The functions run as plain Node modules, so these files import each other by their `.js` names; `api/tsconfig.json` makes the build fail otherwise.

## The scene

| File                                | What it does                                                               |
| ----------------------------------- | -------------------------------------------------------------------------- |
| `src/components/MissionScene.tsx`   | plays the burns and the pull-back, and draws each frame                    |
| `src/components/SceneCanvases.tsx`  | the sky and smoke canvases                                                 |
| `src/components/PadScene.tsx`       | the pad, its tower and the crowd                                           |
| `src/components/LaunchSite.tsx`     | the ground around the pad                                                  |
| `src/pixel/burn.ts`                 | where the rocket, plume, smoke and spent stage are at any moment of a burn |
| `src/pixel/camera.ts`               | where the camera stands                                                    |
| `src/pixel/arc.ts`                  | the shape of the route                                                     |
| `src/pixel/scenery.ts`              | where the planets and clouds stand                                         |
| `src/pixel/sprites.ts`, `rocket.ts` | the art itself                                                             |
| `src/pixel/images.ts`               | the art painted once and kept as images                                    |
