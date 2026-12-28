import { launchNumberAt, launchNumberFromAddress } from "./questions/schedule";

/** What the page shows, decided by the address and the clock. */
export type Route =
  | { screen: "countdown"; days: number }
  | { screen: "today"; launch: number }
  | { screen: "archive"; today: number }
  /** A past launch from the archive, or a future one opened with `&test`: played apart from today's run and streak. */
  | { screen: "replay"; launch: number }
  | { screen: "not-yet"; launch: number };

/**
 * `?archive` lists past launches; `?launch=N` plays launch N. A future
 * launch only opens with `&test`, for checking a set on a preview, or before
 * the first launch, when every set is still a preview.
 */
export function routeFor(search: string, now: Date): Route {
  const today = launchNumberAt(now);
  const params = new URLSearchParams(search);
  const named = launchNumberFromAddress(search);
  if (named !== null) {
    if (named === today) return { screen: "today", launch: today };
    if (named < today || params.has("test") || today < 1)
      return { screen: "replay", launch: named };
    return { screen: "not-yet", launch: named };
  }
  if (today < 1) return { screen: "countdown", days: 1 - today };
  if (params.has("archive")) return { screen: "archive", today };
  return { screen: "today", launch: today };
}

/**
 * Whether a page opened earlier now shows the wrong thing, because the day
 * has changed since: phones keep a tab for days. A run already under way when
 * midnight passes may be finished the next day, as long as the server still
 * takes its guesses; after that it is over.
 */
export function isOutOfDate(
  route: Route,
  now: Date,
  isRunUnderway: boolean,
): boolean {
  const today = launchNumberAt(now);
  switch (route.screen) {
    case "today": {
      const daysLate = today - route.launch;
      return daysLate > 1 || (daysLate === 1 && !isRunUnderway);
    }
    case "countdown":
      return 1 - today !== route.days;
    case "archive":
      return today !== route.today;
    case "not-yet":
      return route.launch <= today;
    case "replay":
      return false;
  }
}

/** The address of a screen, relative to where the game is served. */
export const hrefFor = {
  today: () => import.meta.env.BASE_URL,
  archive: () => `${import.meta.env.BASE_URL}?archive`,
  launch: (launch: number) => `${import.meta.env.BASE_URL}?launch=${launch}`,
};
