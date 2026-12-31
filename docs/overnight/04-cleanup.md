# Job 4: cleanup

Nothing a player sees or does has changed.

## What changed

- **`MissionScene.tsx` is split**, from 1,556 lines to about 780. Half of it was plain calculation that draws nothing: that is now `src/pixel/burn.ts` (where everything is at each moment of a burn), `camera.ts`, `scenery.ts` and `images.ts`, with the two canvases in `src/components/SceneCanvases.tsx`.
- **Dead code removed:** `daysUntilFirstLaunch` and its test (nothing called it), six exports used only in their own file, and two pairs of CSS rules that repeated a selector.
- **Comments:** the exported functions that had none now say what they are for.
- **Docs:**
  - `docs/architecture.md` is new: a launch from its question file to the flight report, with the files at each step.
  - The README's file list was missing six modules.
  - `docs/backend.md` now covers all four tables and all four functions, and no longer talks of resume as something to come.
  - `docs/roadmap.md` now says sets run through launch #100 and that the domain is settled.
  - Every file path, link and `npm run` command in the docs was checked by script.

## Looked for, and not found

- **Unused dependencies:** none (knip).
- **Unused CSS:** none. Every class, variable and animation in `app.css` is used; the five that look unused (`frame-0`, `light-1` and so on) are put together in code.
- **Leftover TODOs:** none.
- **Superseded documents:** none beyond the one already in `docs/archive/`.

## Left alone

- **The countdown screen** can't come up any more, now that the first launch has flown, except on a device whose clock is wrong. It is small, tested, and what a changed first launch date would need.
- **`PadScene.tsx`, `LaunchSite.tsx` and `sprites.ts`** are long because they are lists of art, not because they are complicated.

## Bundle size

| File       | `main`                     | After jobs 2 and 3 | After this job     |
| ---------- | -------------------------- | ------------------ | ------------------ |
| JavaScript | 302.3 kB (98.0 kB gzipped) | 306.7 kB (99.4 kB) | 307.1 kB (99.6 kB) |
| CSS        | 23.4 kB (5.9 kB)           | 23.5 kB (5.9 kB)   | 23.5 kB (5.9 kB)   |

The cleanup saved nothing here: the bundler already left the unused code out. The growth since `main` is the retry, the error reports and the fixes.

## Checks

Lint, formatting, build and unit tests pass. The end-to-end run passed 49 of 50. The other test timed out while an install and a coverage run were using the same processors; repeated on its own, it passed 12 times out of 12.

The eight moments on phone and desktop were captured again. All eight phone shots are identical to `main` to the pixel, and so are six of the desktop ones; the other two differ by about 40 pixels, as `main` does from itself.
