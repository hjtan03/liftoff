import { useEffect, useState } from "react";
import { readStorage } from "./browserStorage";
import { Archive } from "./components/Archive";
import { Game } from "./components/Game";
import { BrandLink, IdlePadScreen, Shell } from "./components/Shell";
import { reportError } from "./errorReporting";
import { RUN_STORAGE_KEY, summarizeSavedRun } from "./game/progress";
import {
  firstLaunchDateInFull,
  formatQuestionSetId,
} from "./questions/schedule";
import {
  fetchQuestionSet,
  type LoadedQuestionSet,
  QuestionSetNotFoundError,
} from "./questions/source";
import { hrefFor, isOutOfDate, routeFor } from "./route";

/** Where the question sets are served, one file per launch. */
const QUESTION_SETS_URL = `${import.meta.env.BASE_URL}questions/`;

type QuestionSetLoad =
  | { status: "loading" }
  /** No set was published for this launch. */
  | { status: "missing" }
  | { status: "failed" }
  | { status: "loaded"; questionSet: LoadedQuestionSet };

/** Picks the screen from the address, loads its question set, and says so plainly when there is none or it can't be reached. */
export function App() {
  const [route] = useState(() => routeFor(window.location.search, new Date()));
  const launch =
    route.screen === "today" || route.screen === "replay" ? route.launch : null;
  const [load, setLoad] = useState<QuestionSetLoad>({ status: "loading" });
  /** How many times the player has asked for another try; each one loads the set again. */
  const [retries, setRetries] = useState(0);

  useEffect(() => {
    if (launch === null) return;
    let isStale = false;
    fetchQuestionSet(`${QUESTION_SETS_URL}${formatQuestionSetId(launch)}.json`)
      .then((questionSet) => {
        if (!isStale) setLoad({ status: "loaded", questionSet });
      })
      .catch((error: unknown) => {
        if (isStale) return;
        if (error instanceof QuestionSetNotFoundError) {
          setLoad({ status: "missing" });
          return;
        }
        reportError(error);
        setLoad({ status: "failed" });
      });
    return () => {
      isStale = true;
    };
  }, [launch, retries]);

  // Coming back to a page left open since another day loads the new day's launch.
  useEffect(() => {
    const reloadIfOutOfDate = () => {
      if (document.visibilityState !== "visible") return;
      const saved = summarizeSavedRun(readStorage(RUN_STORAGE_KEY));
      const isRunUnderway = saved !== null && !saved.isFinished;
      if (isOutOfDate(route, new Date(), isRunUnderway))
        window.location.reload();
    };
    document.addEventListener("visibilitychange", reloadIfOutOfDate);
    window.addEventListener("pageshow", reloadIfOutOfDate);
    return () => {
      document.removeEventListener("visibilitychange", reloadIfOutOfDate);
      window.removeEventListener("pageshow", reloadIfOutOfDate);
    };
  }, [route]);

  if (route.screen === "countdown") {
    return (
      <Shell readout={<BrandLink />} status="Countdown" screen="other">
        <IdlePadScreen>
          <div className="card countdown">
            <p className="label">Launch #001</p>
            <p className="countdown-days num">
              T−{route.days} {route.days === 1 ? "day" : "days"}
            </p>
            <p className="note">
              The first daily launch lifts off at midnight Eastern on{" "}
              {firstLaunchDateInFull()}. Five questions, one rocket, a new
              flight every day.
            </p>
          </div>
        </IdlePadScreen>
      </Shell>
    );
  }
  if (route.screen === "archive") return <Archive today={route.today} />;
  if (route.screen === "not-yet") {
    return (
      <Shell
        readout={<BrandLink />}
        status={`Launch #${formatQuestionSetId(route.launch)}`}
      >
        <IdlePadScreen>
          <div className="card countdown">
            <p className="countdown-days num">Still on the pad.</p>
            <p className="note">
              Launch #{formatQuestionSetId(route.launch)} hasn’t lifted off yet.{" "}
              <a href={hrefFor.today()}>Fly today’s launch</a> instead.
            </p>
          </div>
        </IdlePadScreen>
      </Shell>
    );
  }

  const screen = route.screen === "today" ? "today" : "replay";
  if (load.status === "loading") {
    return (
      <Shell readout={<BrandLink />} status="Loading" screen={screen}>
        <IdlePadScreen>
          <p className="card countdown note">Loading the day’s questions…</p>
        </IdlePadScreen>
      </Shell>
    );
  }
  if (load.status === "missing") {
    return (
      <Shell readout={<BrandLink />} status="No launch" screen={screen}>
        <IdlePadScreen>
          <div className="card countdown">
            {screen === "today" ? (
              <>
                <p className="countdown-days num">No launch today.</p>
                <p className="note">
                  Check back tomorrow, or{" "}
                  <a href={hrefFor.archive()}>fly a past launch</a> from the
                  archive.
                </p>
              </>
            ) : (
              <>
                <p className="countdown-days num">No such launch.</p>
                <p className="note">
                  That one never made it to the pad.{" "}
                  <a href={hrefFor.archive()}>Pick another</a> from the archive.
                </p>
              </>
            )}
          </div>
        </IdlePadScreen>
      </Shell>
    );
  }
  if (load.status === "failed") {
    return (
      <Shell readout={<BrandLink />} status="Could not load" screen={screen}>
        <IdlePadScreen>
          <div className="card countdown" role="alert">
            <p className="countdown-days num">Lost the signal.</p>
            <p className="note">
              The day’s questions didn’t arrive. Check your connection, then try
              again.
            </p>
            <button
              className="fire"
              type="button"
              onClick={() => {
                setLoad({ status: "loading" });
                setRetries((count) => count + 1);
              }}
            >
              Try again
            </button>
          </div>
        </IdlePadScreen>
      </Shell>
    );
  }
  return (
    <Game questionSet={load.questionSet} isToday={route.screen === "today"} />
  );
}
