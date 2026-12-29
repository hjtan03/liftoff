# Job 2: the error screen on phones

## The cause

**Confirmed: Google Fonts being slow crashed the game in Safari.** Safari applies none of a page's styles while a stylesheet in its head is still loading. The game's script doesn't wait for that. So when the font server hadn't answered yet, the scene measured the size of an art pixel, got nothing, treated it as 0, divided by it, and React fell over: "Houston, we have a problem." Once the fonts were in the phone's cache the race was usually won, which is why refreshing a few times helped.

How sure this is: in Safari's engine (Playwright's WebKit, iPhone 13 profile) the live site crashed on **9 of 18 loads**, every time with an art pixel of 0 and the font stylesheet still pending. The build from `main` crashed on every load when served locally. With the fix, no load crashed in any of the cases tried. It has not been tried on a real iPhone.

**Confirmed in tests, though how often players hit them isn't known:**

- **One failed request ended the game.** The questions were asked for once, and any failure showed the browser's own words ("Load failed").
- **A script or stylesheet that didn't load left a blank page.**
- **On iOS before 15.4, a saved run crashed every load**, because `Object.hasOwn` doesn't exist there.
- **A phone that refuses the game a canvas** (short of memory, say) crashed it.

**Checked and fine:** blocked or empty localStorage, damaged saved runs (they start over), the time zone code, a missing `crypto.randomUUID` (no crowd line, no crash), and audio, which only starts from a tap.

## What changed

| Problem                 | Now                                                                                                                                                  |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Scene drawn too early   | It waits until it has a size to draw at, and measures again as its box changes and when the page has loaded                                          |
| Fonts hold up the page  | They load without blocking; text shows in a fallback face until they arrive                                                                          |
| One failed request      | Three tries over about 2.5 seconds for network errors, server errors and unreadable answers, never for a 404; a try that hangs is dropped after 10 s |
| The raw error message   | "Lost the signal." with a **Try again** button                                                                                                       |
| Script fails to load    | The page reloads itself once, then says it couldn't load                                                                                             |
| Old page after a deploy | Files under `/assets/` are now cached for a year, so an old page still finds its own copies                                                          |
| No error reports        | `POST /api/error` stores errors in a new `client_errors` table, at most five a page load, with no player id                                          |

- **Caching of the page itself needed no change.** Vercel already sends `index.html` with `max-age=0, must-revalidate` (checked on the live site).
- **Supported browsers** are now written down in the README and set as the build target: Safari and iOS 15.4, Chrome and Edge 111, Firefox 114. Before, the build assumed iOS 16.4 without saying so. The oldest versions themselves were not tested, only the current engines.
- **The end-to-end tests also run in WebKit on an iPhone profile**, on this branch and in CI, on Linux.
- The test that expected the text "HTTP 503" on screen now expects the new card, since replacing that text was the point.

## What Justin has to do

1. **Run the migration** `supabase/migrations/20261228000000_client_errors.sql` in the Supabase SQL Editor, before merging. Without it the game plays as normal, but every error report fails and is lost.
2. **Merge, and let Vercel deploy.** No new environment variables are needed.
3. **Open the site on a real iPhone** in a private tab a few times, so nothing is cached.
4. **Look at query 8** in `docs/analytics.sql` a few days later to see what is still breaking.
