import {
  HINT_KINDS,
  type HintKind,
  isHintList,
  scoreGuess,
} from "../game/scoring.js";
import { launchNumberAt } from "../questions/schedule.js";
import type { QuestionSet } from "../questions/schema.js";
import { computeAnswer } from "../questions/source.js";
import {
  CLIENT_ERROR_LIMITS,
  EVENT_NAMES,
  type ApiError,
  type ClientErrorReport,
  type Crowd,
  type EventName,
  type EventResponse,
  type CrowdResponse,
  type GuessConflict,
  type GuessRequest,
  type GuessResponse,
} from "./contract.js";

/**
 * The API's rules as plain functions: data in, a status and a body out. They
 * never touch the database or the file system directly; the Vercel functions
 * in api/ pass those in, and the tests pass fakes.
 */

export type StoredGuess = {
  playerId: string;
  launch: number;
  stage: number;
  questionId: string;
  guess: number;
  hit: boolean;
  exact: boolean;
  points: number;
  logError: number;
  hints: HintKind[];
};

export interface GuessStore {
  /** Records the player (if new) and the guess; "duplicate" when the stage was already submitted. */
  insertGuess(guess: StoredGuess): Promise<"inserted" | "duplicate">;
  findGuess(
    playerId: string,
    launch: number,
    stage: number,
  ): Promise<StoredGuess | null>;
  crowdStats(
    launch: number,
    stage: number,
    logError: number | null,
  ): Promise<Crowd>;
  /** Records the player (if new) and the event; a repeat of the same event for the same launch is ignored. */
  insertEvent(playerId: string, launch: number, name: EventName): Promise<void>;
}

export interface ErrorStore {
  insertClientError(report: ClientErrorReport): Promise<void>;
}

export type Dependencies = {
  store: GuessStore;
  /** The published question set for a launch, or null when none exists. */
  loadQuestionSet(launch: number): Promise<QuestionSet | null>;
};

export type ApiResult =
  | { status: 200; body: GuessResponse | CrowdResponse | EventResponse }
  | { status: 409; body: GuessConflict }
  | { status: 400 | 403 | 404 | 500; body: ApiError };

const PLAYER_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_GUESS = 1e15;

/**
 * A launch a player can be submitting right now: today's, in the launch time
 * zone the game also uses, or the one either side of it, for a run started
 * just before midnight and a device whose clock runs a little fast.
 */
export function isPlayableLaunch(launch: number, now: Date): boolean {
  const today = launchNumberAt(now);
  return launch >= 1 && launch >= today - 1 && launch <= today + 1;
}

/** How far off a guess is, on a scale where 2× too high and 2× too low count the same. */
export function logError(guess: number, answer: number): number {
  // Published answers are positive; a non-positive one can only be infinitely far off.
  if (answer <= 0) return Number.MAX_VALUE;
  return Math.abs(Math.log(guess / answer));
}

/**
 * The request body if it is a valid guess, otherwise a message saying what is
 * wrong. Fields the game no longer sends (a confidence band, assumed factor
 * values) are ignored, so an older page still open in a tab keeps working.
 */
export function parseGuessRequest(
  body: unknown,
): Required<GuessRequest> | string {
  if (typeof body !== "object" || body === null || Array.isArray(body))
    return "the body must be a JSON object";
  const { launch, stage, guess, hints = [] } = body as Record<string, unknown>;
  if (!Number.isInteger(launch) || (launch as number) < 1)
    return "launch must be a positive integer";
  if (
    !Number.isInteger(stage) ||
    (stage as number) < 1 ||
    (stage as number) > 5
  )
    return "stage must be an integer from 1 to 5";
  if (
    typeof guess !== "number" ||
    !Number.isFinite(guess) ||
    guess <= 0 ||
    guess >= MAX_GUESS
  )
    return `guess must be a number above 0 and below ${MAX_GUESS}`;
  if (!isHintList(hints))
    return `hints must be a list of ${HINT_KINDS.join(", ")}`;
  return {
    launch: launch as number,
    stage: stage as number,
    guess,
    // Each once and in one order, however they came.
    hints: HINT_KINDS.filter((kind) => hints.includes(kind)),
  };
}

function error(
  status: 400 | 403 | 404,
  code: ApiError["error"],
  message: string,
): ApiResult {
  return { status, body: { error: code, message } };
}

/** POST /api/guess */
export async function handleGuess(
  input: { playerId: string | null; body: unknown; now: Date },
  dependencies: Dependencies,
): Promise<ApiResult> {
  const { playerId, body, now } = input;
  if (playerId === null || !PLAYER_ID.test(playerId))
    return error(
      400,
      "invalid-player",
      "the x-player-id header must be a UUID",
    );
  const request = parseGuessRequest(body);
  if (typeof request === "string")
    return error(400, "invalid-request", request);
  if (!isPlayableLaunch(request.launch, now))
    return error(
      403,
      "launch-not-playable",
      `launch ${request.launch} is not being played today`,
    );

  const set = await dependencies.loadQuestionSet(request.launch);
  const question = set?.questions[request.stage - 1];
  if (!question)
    return error(
      404,
      "not-found",
      `launch ${request.launch} has no stage ${request.stage}`,
    );

  const answer = computeAnswer(question);
  const scored = scoreGuess({
    answer,
    guess: request.guess,
    hints: request.hints,
  });
  const stored: StoredGuess = {
    playerId,
    launch: request.launch,
    stage: request.stage,
    questionId: question.id,
    guess: request.guess,
    hit: scored.hit,
    exact: scored.exact,
    points: scored.points,
    logError: logError(request.guess, answer),
    hints: request.hints,
  };
  // A guess made with a hint isn't ranked against the players who had none.
  const rankedLogError = request.hints.length === 0 ? stored.logError : null;

  const outcome = await dependencies.store.insertGuess(stored);
  if (outcome === "duplicate") {
    const existing = await dependencies.store.findGuess(
      playerId,
      request.launch,
      request.stage,
    );
    if (!existing) throw new Error("a duplicate guess could not be found");
    return {
      status: 409,
      body: {
        error: "already-submitted",
        message: `stage ${request.stage} of launch ${request.launch} was already submitted`,
        result: {
          hit: existing.hit,
          exact: existing.exact,
          points: existing.points,
        },
        crowd: await dependencies.store.crowdStats(
          request.launch,
          request.stage,
          // The reveal shows it about the guess just made, not the one recorded.
          rankedLogError,
        ),
      },
    };
  }

  return {
    status: 200,
    body: {
      hit: scored.hit,
      exact: scored.exact,
      points: scored.points,
      crowd: await dependencies.store.crowdStats(
        request.launch,
        request.stage,
        rankedLogError,
      ),
    },
  };
}

/** GET /api/crowd?launch=N */
export async function handleCrowd(
  input: { launch: string | null; now: Date },
  dependencies: Dependencies,
): Promise<ApiResult> {
  const launch = Number(input.launch);
  if (input.launch === null || !/^\d+$/.test(input.launch) || launch < 1)
    return error(400, "invalid-request", "launch must be a positive integer");
  if (launch > launchNumberAt(input.now) + 1)
    return error(
      403,
      "launch-not-playable",
      `launch ${launch} has not started`,
    );
  const set = await dependencies.loadQuestionSet(launch);
  if (!set) return error(404, "not-found", `launch ${launch} has no set`);
  const stages = await Promise.all(
    set.questions.map(async (_, index) => {
      const { players, unhintedPlayers, closeShare } =
        await dependencies.store.crowdStats(launch, index + 1, null);
      return { stage: index + 1, players, unhintedPlayers, closeShare };
    }),
  );
  return { status: 200, body: { launch, stages } };
}

/** POST /api/event: one thing the game saw a player do, for the analytics. */
export async function handleEvent(
  input: { playerId: string | null; body: unknown; now: Date },
  dependencies: Pick<Dependencies, "store">,
): Promise<ApiResult> {
  const { playerId, body, now } = input;
  if (playerId === null || !PLAYER_ID.test(playerId))
    return error(
      400,
      "invalid-player",
      "the x-player-id header must be a UUID",
    );
  if (typeof body !== "object" || body === null || Array.isArray(body))
    return error(400, "invalid-request", "the body must be a JSON object");
  const { launch, name } = body as Record<string, unknown>;
  if (!Number.isInteger(launch) || (launch as number) < 1)
    return error(400, "invalid-request", "launch must be a positive integer");
  if (!EVENT_NAMES.includes(name as EventName))
    return error(
      400,
      "invalid-request",
      `name must be one of ${EVENT_NAMES.join(", ")}`,
    );
  // Past launches are replayed from the archive; a launch not yet started can't have happened.
  if ((launch as number) > launchNumberAt(now) + 1)
    return error(
      403,
      "launch-not-playable",
      `launch ${launch} has not started`,
    );
  await dependencies.store.insertEvent(
    playerId,
    launch as number,
    name as EventName,
  );
  return { status: 200, body: { recorded: true } };
}

/**
 * A field of an error report as it can be stored: cut to its limit, without
 * the null characters and broken surrogate pairs Postgres refuses, and empty
 * when the page sent no text.
 */
function reportField(
  body: Record<string, unknown>,
  field: keyof ClientErrorReport,
): string {
  const value = body[field];
  if (typeof value !== "string") return "";
  return value
    .slice(0, CLIENT_ERROR_LIMITS[field])
    .replaceAll("\0", "")
    .replace(/\p{Surrogate}/gu, "\uFFFD");
}

/** POST /api/error: an error the page hit. Anyone can send one, so it is only ever stored, cut to size. */
export async function handleClientError(
  input: { body: unknown },
  dependencies: { store: ErrorStore },
): Promise<ApiResult> {
  const { body } = input;
  if (typeof body !== "object" || body === null || Array.isArray(body))
    return error(400, "invalid-request", "the body must be a JSON object");
  const fields = body as Record<string, unknown>;
  const report: ClientErrorReport = {
    message: reportField(fields, "message"),
    stack: reportField(fields, "stack"),
    route: reportField(fields, "route"),
    userAgent: reportField(fields, "userAgent"),
    appVersion: reportField(fields, "appVersion"),
  };
  if (!report.message.trim())
    return error(400, "invalid-request", "message must be some text");
  await dependencies.store.insertClientError(report);
  return { status: 200, body: { recorded: true } };
}
