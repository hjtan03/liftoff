import type { LoadedQuestionSet } from "../questions/source";
import { emojiGrid, isHintList, TIERS } from "./scoring";
import { initialGameState, type GameState, type StageResult } from "./state";

/**
 * What the browser remembers between visits: the run in progress for today's
 * launch, a history of launches finished on their own day that streaks are
 * counted from, and a separate run for each launch replayed from the archive.
 * Everything here is pure; the component reads and writes storage.
 */

/**
 * What every save's key starts with. Saves go by launch number, so when the
 * numbering starts over, as it did on January 1, 2027, this changes too and
 * the old saves can't be taken for the new launches'.
 */
const SAVE_KEY_PREFIX = "liftoff.2027.";
export const RUN_STORAGE_KEY = `${SAVE_KEY_PREFIX}run`;
export const HISTORY_STORAGE_KEY = `${SAVE_KEY_PREFIX}history`;
/** Archive replays are kept under keys starting with this. */
const ARCHIVE_RUN_KEY_PREFIX = `${SAVE_KEY_PREFIX}archive.`;

/** Where an archive replay of a launch is kept, apart from today's run and the history. */
export function archiveRunKey(launchNumber: string): string {
  return `${ARCHIVE_RUN_KEY_PREFIX}${launchNumber}`;
}

/** Whether a key holds a run, today's or a replay's, rather than the history. */
export function isRunKey(key: string): boolean {
  return key === RUN_STORAGE_KEY || key.startsWith(ARCHIVE_RUN_KEY_PREFIX);
}

/** Whether a key holds a save from before January 1, 2027, numbered the old way. */
export function isOldSaveKey(key: string): boolean {
  return (
    key === "liftoff.run" ||
    key === "liftoff.history" ||
    key.startsWith("liftoff.archive.")
  );
}

/** Version 2 dropped the confidence band and the assumptions step; a version 1 run in progress starts over. */
const RUN_FORMAT_VERSION = 2;

type SavedRun = {
  version: typeof RUN_FORMAT_VERSION;
  launchNumber: string;
  stageCount: number;
  state: Pick<
    GameState,
    "stageIndex" | "phase" | "guessText" | "notes" | "hints" | "stageResults"
  >;
};

/** A finished launch: what it scored and its emoji grid. */
export type FinishedLaunch = { points: number; grid: string };

/** Finished launches by launch number. */
export type LaunchHistory = Record<string, FinishedLaunch>;

export type Streak = { current: number; best: number; played: number };

/** The run as text for localStorage; the questions are left out, since they are fetched again. */
export function serializeRun(state: GameState): string {
  const saved: SavedRun = {
    version: RUN_FORMAT_VERSION,
    launchNumber: state.launchNumber,
    stageCount: state.questions.length,
    state: {
      stageIndex: state.stageIndex,
      phase: state.phase,
      guessText: state.guessText,
      notes: state.notes,
      hints: state.hints,
      stageResults: state.stageResults,
    },
  };
  return JSON.stringify(saved);
}

/**
 * The game to start with: the saved run when it belongs to this launch and
 * reads back intact, otherwise a fresh one. A run from another day, another
 * format, or a damaged entry is ignored rather than trusted.
 */
export function restoreRun(
  questionSet: LoadedQuestionSet,
  saved: string | null,
): GameState {
  const fresh = initialGameState(questionSet);
  if (!saved) return fresh;
  let parsed: unknown;
  try {
    parsed = JSON.parse(saved);
  } catch {
    return fresh;
  }
  if (!isSavedRunFor(parsed, questionSet)) return fresh;
  const { state } = parsed;
  return {
    ...fresh,
    ...state,
    // A run saved before there were hints took none.
    hints: state.hints ?? [],
    stageResults: state.stageResults.map((result) => ({
      ...result,
      hints: result.hints ?? [],
    })),
    // A reveal that was mid-animation resumes settled.
    animatingStageIndex: null,
  };
}

function isSavedRunFor(
  value: unknown,
  questionSet: LoadedQuestionSet,
): value is SavedRun {
  if (typeof value !== "object" || value === null) return false;
  const run = value as Partial<SavedRun>;
  const state = run.state;
  if (
    run.version !== RUN_FORMAT_VERSION ||
    run.launchNumber !== questionSet.id ||
    run.stageCount !== questionSet.questions.length ||
    typeof state !== "object" ||
    state === null
  )
    return false;
  const stageCount = questionSet.questions.length;
  // Every stage before this one has its result, and this one too once revealed; a finished run has them all.
  const resultCount =
    state.phase === "done"
      ? stageCount
      : state.stageIndex + (state.phase === "reveal" ? 1 : 0);
  return (
    Number.isInteger(state.stageIndex) &&
    state.stageIndex >= 0 &&
    state.stageIndex < stageCount &&
    ["ask", "reveal", "done"].includes(state.phase) &&
    typeof state.guessText === "string" &&
    typeof state.notes === "string" &&
    isHintListOrMissing(state.hints) &&
    Array.isArray(state.stageResults) &&
    state.stageResults.length === resultCount &&
    state.stageResults.every(isStageResult)
  );
}

/** How far a saved run got: its emoji grid and points so far, and whether the rocket flew. */
export type RunSummary = { grid: string; points: number; isFinished: boolean };

/** Reads a saved run's progress without its question set, for the archive list; null when there is none worth showing. */
export function summarizeSavedRun(saved: string | null): RunSummary | null {
  if (!saved) return null;
  try {
    const run = JSON.parse(saved) as Partial<SavedRun>;
    const results = run.state?.stageResults;
    // Version 1 runs read the same way here: only their grids and points are shown.
    const version = run.version as number | undefined;
    if (
      (version !== 1 && version !== RUN_FORMAT_VERSION) ||
      !Array.isArray(results)
    )
      return null;
    const revealed = results.filter(
      (result) =>
        typeof result?.emoji === "string" &&
        typeof result.points === "number" &&
        isHintListOrMissing(result.hints),
    );
    if (revealed.length === 0) return null;
    return {
      grid: emojiGrid(revealed),
      points: revealed.reduce((sum, result) => sum + result.points, 0),
      isFinished: run.state?.phase === "done",
    };
  } catch {
    return null;
  }
}

/** Runs saved before there were hints have no list of them. */
function isHintListOrMissing(value: unknown): boolean {
  return value === undefined || isHintList(value);
}

/**
 * Whether a saved stage result has every field the reveal and the report
 * read. A run that fails this starts over rather than crashing the reveal on
 * every load until site data is cleared.
 */
function isStageResult(value: unknown): value is StageResult {
  if (typeof value !== "object" || value === null) return false;
  const result = value as Record<string, unknown>;
  const isNumber = (key: string) =>
    typeof result[key] === "number" && Number.isFinite(result[key]);
  return (
    isNumber("guess") &&
    isNumber("points") &&
    isNumber("shareOff") &&
    isNumber("ratio") &&
    typeof result.tier === "string" &&
    Object.keys(TIERS).includes(result.tier) &&
    typeof result.emoji === "string" &&
    typeof result.notes === "string" &&
    typeof result.hit === "boolean" &&
    typeof result.exact === "boolean" &&
    typeof result.isHigh === "boolean" &&
    isHintListOrMissing(result.hints)
  );
}

/** The saved history, with anything that isn't a finished launch dropped, so one damaged entry doesn't cost the streak. */
export function parseHistory(saved: string | null): LaunchHistory {
  if (!saved) return {};
  try {
    const parsed: unknown = JSON.parse(saved);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed))
      return {};
    const history: LaunchHistory = {};
    for (const [launch, entry] of Object.entries(parsed)) {
      if (
        /^\d+$/.test(launch) &&
        typeof entry?.points === "number" &&
        typeof entry?.grid === "string"
      )
        history[launch] = { points: entry.points, grid: entry.grid };
    }
    return history;
  } catch {
    return {};
  }
}

/** Records a finished launch; replaying a launch keeps its first result. */
export function recordFinishedLaunch(
  history: LaunchHistory,
  launchNumber: string,
  finished: FinishedLaunch,
): LaunchHistory {
  if (history[launchNumber]) return history;
  return { ...history, [launchNumber]: finished };
}

/**
 * Streaks count consecutive launches finished. The current streak survives
 * until a whole launch is missed: if today's is not finished yet, it counts up
 * to yesterday's.
 */
export function computeStreak(
  history: LaunchHistory,
  todayLaunch: number,
): Streak {
  const finished = new Set(Object.keys(history).map(Number));
  let best = 0;
  let run = 0;
  for (const launch of [...finished].sort((a, b) => a - b)) {
    run = finished.has(launch - 1) ? run + 1 : 1;
    best = Math.max(best, run);
  }
  let current = 0;
  let launch = finished.has(todayLaunch) ? todayLaunch : todayLaunch - 1;
  while (finished.has(launch)) {
    current += 1;
    launch -= 1;
  }
  return { current, best, played: finished.size };
}
