import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { easeOutCubic, prefersReducedMotion, tween } from "../animation";
import {
  fetchCrowd,
  submitGuess,
  trackEvent,
  type CrowdState,
} from "../api/client";
import { readStorage, writeStorage } from "../browserStorage";
import { Calculator } from "../calculator/Calculator";
import {
  archiveRunKey,
  computeStreak,
  HISTORY_STORAGE_KEY,
  parseHistory,
  recordFinishedLaunch,
  restoreRun,
  RUN_STORAGE_KEY,
  serializeRun,
} from "../game/progress";
import { routePosition } from "../game/journey";
import { formatNumber } from "../game/numbers";
import { emojiGrid, maxTotalPoints } from "../game/scoring";
import { gameReducer, shownStageResults } from "../game/state";
import type { LoadedQuestionSet } from "../questions/source";
import { ANSWER_INPUT_ID } from "./AskStage";
import { LaunchReport } from "./LaunchReport";
import { MissionScene } from "./MissionScene";
import { Shell } from "./Shell";
import { StageScreen } from "./StageScreen";

const FUEL_COUNT_UP_MS = 700;

type Props = {
  questionSet: LoadedQuestionSet;
  /**
   * Today's launch counts: its guesses are recorded with the server and its
   * finish goes into the history streaks are counted from. Any other launch is
   * a replay, kept in its own storage, with the crowd from its own day.
   */
  isToday: boolean;
};

/** One launch from its first question to the flight report: holds the run, saves it, records it with the server, and hands each part of the screen its share. */
export function Game({ questionSet, isToday }: Props) {
  const runKey = isToday ? RUN_STORAGE_KEY : archiveRunKey(questionSet.id);
  /** The run as the browser left it, or a fresh one. */
  const [restoredGame] = useState(() =>
    restoreRun(questionSet, readStorage(runKey)),
  );
  const [game, dispatch] = useReducer(gameReducer, restoredGame);
  const [isCalculatorOpen, setCalculatorOpen] = useState(false);
  /** Whether the camera has pulled back over the finished flight, so the report can come up over it. */
  const [hasPulledBack, setHasPulledBack] = useState(
    // A launch finished before this visit shows its report straight away.
    () => restoredGame.phase === "done",
  );
  /** The crowd for each stage of this run, by stage index, filled in as the server answers. */
  const [crowdByStage, setCrowdByStage] = useState<Record<number, CrowdState>>(
    () =>
      Object.fromEntries(
        (isToday ? restoredGame.stageResults : questionSet.questions).map(
          (_, index) => [index, { status: "loading" } satisfies CrowdState],
        ),
      ),
  );
  const [storedHistory] = useState(() =>
    parseHistory(readStorage(HISTORY_STORAGE_KEY)),
  );

  const launch = Number(questionSet.id);

  // Analytics: who opens a launch, today's or a replay, and who flies it to the end.
  useEffect(() => {
    trackEvent(launch, isToday ? "launch_opened" : "replay_opened");
  }, [launch, isToday]);
  useEffect(() => {
    if (game.phase === "done")
      trackEvent(launch, isToday ? "launch_finished" : "replay_finished");
  }, [launch, isToday, game.phase]);

  // Every change to the run is saved, so a refresh resumes where it left off.
  useEffect(() => {
    writeStorage(runKey, serializeRun(game));
  }, [runKey, game]);

  // A restored run shows its crowd lines again without re-posting its guesses;
  // a replay shows the crowd from its launch day for every stage.
  useEffect(() => {
    const restoredStages = isToday
      ? restoredGame.stageResults.length
      : questionSet.questions.length;
    if (restoredStages === 0) return;
    let isStale = false;
    void fetchCrowd(Number(restoredGame.launchNumber)).then((crowds) => {
      if (isStale) return;
      setCrowdByStage((current) => {
        const next = { ...current };
        for (let index = 0; index < restoredStages; index += 1) {
          if (next[index]?.status !== "loading") continue;
          const crowd = crowds?.[index];
          next[index] = crowd
            ? { status: "loaded", crowd }
            : { status: "unavailable" };
        }
        return next;
      });
    });
    return () => {
      isStale = true;
    };
  }, [restoredGame, isToday, questionSet]);

  /** What goes into the history: today's launch once the rocket has flown; null before that, and for a replay. */
  const finishedToday = useMemo(() => {
    if (!isToday || game.phase !== "done") return null;
    return {
      points: game.stageResults.reduce((sum, result) => sum + result.points, 0),
      grid: emojiGrid(game.stageResults),
    };
  }, [isToday, game.phase, game.stageResults]);

  // Added to the history as it is now, not as it was when the page loaded:
  // this launch may have been flown already, or another tab may have finished
  // a newer one.
  useEffect(() => {
    if (!finishedToday) return;
    const saved = parseHistory(readStorage(HISTORY_STORAGE_KEY));
    const next = recordFinishedLaunch(saved, game.launchNumber, finishedToday);
    if (next !== saved) writeStorage(HISTORY_STORAGE_KEY, JSON.stringify(next));
  }, [finishedToday, game.launchNumber]);

  const streak = computeStreak(
    finishedToday
      ? recordFinishedLaunch(storedHistory, game.launchNumber, finishedToday)
      : storedHistory,
    Number(game.launchNumber),
  );

  /** Fires the stage, which scores and reveals it, and records it with the server, which answers with the crowd. */
  const fireStage = (guess: number) => {
    const stageIndex = game.stageIndex;
    if (game.notes.trim()) trackEvent(launch, "notes_used");
    dispatch({ type: "stage-fired", guess });
    // A replay's guesses are its own; the crowd it shows is from launch day.
    if (!isToday) return;
    setCrowdByStage((crowds) => ({
      ...crowds,
      [stageIndex]: { status: "loading" },
    }));
    void submitGuess({
      launch: Number(game.launchNumber),
      stage: stageIndex + 1,
      guess,
      hints: game.hints,
    }).then((crowd) =>
      setCrowdByStage((crowds) => ({
        ...crowds,
        [stageIndex]: crowd
          ? { status: "loaded", crowd }
          : { status: "unavailable" },
      })),
    );
  };

  const launchLabel = isToday
    ? `Launch #${game.launchNumber}`
    : `Replay #${game.launchNumber}`;
  const metaText =
    game.phase === "done"
      ? `${launchLabel} · Flight report`
      : `${launchLabel} · Stage ${game.stageIndex + 1} of ${game.questions.length}`;
  const shownResults = shownStageResults(game);
  // How each stage stands for the pips: revealed, or the one being asked, or still to come.
  const stageStatuses = shownResults.map((result, index) =>
    result
      ? result.hit
        ? "fired"
        : "misfire"
      : index === game.stageIndex && game.phase !== "done"
        ? "current"
        : "pending",
  );
  const fuelBanked = shownResults.reduce(
    (sum, result) => sum + (result?.points ?? 0),
    0,
  );
  // The rocket rests where the fuel shown so far carries it, and a burning stage carries it on from there.
  const maxPoints = maxTotalPoints(game.questions.length);
  const restingPosition = routePosition(fuelBanked, maxPoints);
  const burningIndex = game.animatingStageIndex;
  const burn =
    burningIndex === null
      ? null
      : {
          stageIndex: burningIndex,
          from: restingPosition,
          to: routePosition(
            fuelBanked + game.stageResults[burningIndex].points,
            maxPoints,
          ),
          isScrub: !game.stageResults[burningIndex].hit,
          onFinished: () => dispatch({ type: "reveal-animation-finished" }),
        };
  const shownFuel = useTweenedNumber(fuelBanked, FUEL_COUNT_UP_MS);
  const stagesDescription = stageStatuses
    .map(
      (status, index) =>
        `Stage ${index + 1}: ${status === "misfire" ? "scrubbed" : status}`,
    )
    .join(", ");

  return (
    <>
      <Shell
        readout={
          <>
            <span className="hud-label">Fuel</span>
            <span className="hud-number num">{formatNumber(shownFuel)}</span>
          </>
        }
        status={
          <>
            <span className="pips" role="img" aria-label={stagesDescription}>
              {stageStatuses.map((status, index) => (
                <span key={index} className={`pip ${status}`} />
              ))}
            </span>
            <span className="meta">{metaText}</span>
          </>
        }
        screen={isToday ? "today" : "replay"}
        scene={
          <MissionScene
            position={restingPosition}
            stagesLeft={
              game.questions.length - shownResults.filter(Boolean).length
            }
            burn={burn}
            pullBack={
              game.phase === "done"
                ? {
                    hasPulledBack,
                    onPulledBack: () => setHasPulledBack(true),
                  }
                : null
            }
            showsRoute
          />
        }
      >
        {game.phase === "done" ? (
          <LaunchReport
            launchNumber={game.launchNumber}
            questions={game.questions}
            stageResults={game.stageResults}
            streak={isToday ? streak : null}
            hasPulledBack={hasPulledBack}
            onShared={() => trackEvent(launch, "result_shared")}
            onRestart={() => {
              dispatch({ type: "game-restarted" });
              setHasPulledBack(false);
              // A replay keeps its launch-day crowd; today's run starts over.
              if (isToday) setCrowdByStage({});
            }}
          />
        ) : (
          <StageScreen
            game={game}
            dispatch={dispatch}
            crowd={crowdByStage[game.stageIndex] ?? { status: "unavailable" }}
            isReplay={!isToday}
            onFire={fireStage}
            isCalculatorOpen={isCalculatorOpen}
            onToggleCalculator={() => {
              if (!isCalculatorOpen) trackEvent(launch, "calculator_used");
              setCalculatorOpen((open) => !open);
            }}
          />
        )}
      </Shell>
      <Calculator
        isOpen={isCalculatorOpen}
        onClose={() => setCalculatorOpen(false)}
        canUseResult={game.phase === "ask"}
        onUseResult={(text) => {
          dispatch({ type: "guess-text-changed", text });
          setCalculatorOpen(false);
          // The answer field is in the dock; focus it so Enter fires right away.
          requestAnimationFrame(() =>
            document.getElementById(ANSWER_INPUT_ID)?.focus(),
          );
        }}
      />
    </>
  );
}

/** Counts from the value shown to the new target over durationMs; jumps when motion is reduced. */
function useTweenedNumber(target: number, durationMs: number): number {
  const [shown, setShown] = useState(target);
  const shownRef = useRef(target);
  useEffect(() => {
    const from = shownRef.current;
    if (from === target) return;
    return tween(prefersReducedMotion() ? 0 : durationMs, (progress) => {
      const value = Math.round(from + (target - from) * easeOutCubic(progress));
      shownRef.current = value;
      setShown(value);
    });
  }, [target, durationMs]);
  return shown;
}
