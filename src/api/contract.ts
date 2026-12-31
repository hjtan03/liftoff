import type { HintKind } from "../game/scoring.js";

/**
 * The contract between the game and the API (docs/backend.md). The game sends
 * a guess; the server recomputes hit, exact and points from the question and
 * answers with the crowd for that stage.
 */

export type GuessRequest = {
  launch: number;
  stage: number;
  guess: number;
  /** The hints taken before firing. A page from before there were hints leaves it out, which means none. */
  hints?: HintKind[];
};

type GuessResult = {
  hit: boolean;
  exact: boolean;
  points: number;
};

export type Crowd = {
  /** Players who submitted this stage, including this guess. */
  players: number;
  /** How many of them took no hint: the ones closeShare and percentile are about. */
  unhintedPlayers: number;
  /** Of the players without hints, the share who got it exactly or within 10%; 0 when there are none. */
  closeShare: number;
  /** The share of players without hints whose guess was further off; null when not asked for, and for a guess made with a hint. */
  percentile: number | null;
};

export type GuessResponse = GuessResult & { crowd: Crowd };

/**
 * What the game reports beyond guesses, for the analytics queries in
 * docs/analytics.sql. Each is kept at most once per player per launch.
 */
export const EVENT_NAMES = [
  /** Today's launch loaded. */
  "launch_opened",
  /** A past launch loaded from the archive. */
  "replay_opened",
  /** Today's rocket flew all five stages. */
  "launch_finished",
  /** An archive replay flew all five stages. */
  "replay_finished",
  /** Copy result was pressed. */
  "result_shared",
  /** The calculator was opened during the launch. */
  "calculator_used",
  /** A stage was fired with something on the scratch pad. */
  "notes_used",
] as const;

export type EventName = (typeof EVENT_NAMES)[number];

export type EventRequest = { launch: number; name: EventName };

export type EventResponse = { recorded: true };

/**
 * An error the page hit, sent so it can be fixed. It carries no player id:
 * the page's address and browser are enough to reproduce one.
 */
export type ClientErrorReport = {
  message: string;
  stack: string;
  /** The path and query the player was on. */
  route: string;
  userAgent: string;
  /** The commit the page was built from. */
  appVersion: string;
};

/** The longest each field is kept, in characters; the page and the server both cut to it, and client_errors checks it. */
export const CLIENT_ERROR_LIMITS: Record<keyof ClientErrorReport, number> = {
  message: 500,
  stack: 4000,
  route: 200,
  userAgent: 400,
  appVersion: 40,
};

/** 409: this player already submitted the stage. Carries what was stored so the client can recover. */
export type GuessConflict = {
  error: "already-submitted";
  message: string;
  result: GuessResult;
  crowd: Crowd;
};

type StageCrowd = { stage: number } & Omit<Crowd, "percentile">;

export type CrowdResponse = { launch: number; stages: StageCrowd[] };

export type ApiError = {
  error:
    | "invalid-player"
    | "invalid-request"
    | "launch-not-playable"
    | "not-found"
    | "internal";
  message: string;
};

/** The header that carries the anonymous player id. */
export const PLAYER_ID_HEADER = "x-player-id";
