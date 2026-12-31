import { beforeEach, describe, expect, it } from "vitest";
import { FIRST_LAUNCH_DATE } from "../questions/schedule.js";
import type { QuestionSet } from "../questions/schema.js";
import {
  CLIENT_ERROR_LIMITS,
  type ClientErrorReport,
  type Crowd,
} from "./contract.js";
import {
  handleClientError,
  handleCrowd,
  handleEvent,
  handleGuess,
  isPlayableLaunch,
  logError,
  parseGuessRequest,
  type Dependencies,
  type GuessStore,
  type StoredGuess,
} from "./handlers.js";

const PLAYER = "11111111-1111-4111-8111-111111111111";
const OTHER_PLAYER = "22222222-2222-4222-8222-222222222222";
const DAY_MS = 86_400_000;
/** Noon UTC two days after the first launch date: launch 3. */
const NOW = new Date(Date.parse(FIRST_LAUNCH_DATE) + 2 * DAY_MS + DAY_MS / 2);

const SET: QuestionSet = {
  id: "003",
  questions: [
    {
      id: "marathon-walk",
      category: "Everyday",
      prompt: "Walking at 5 km/h, how many minutes is a marathon?",
      unit: "min",
      rounding: "round",
      roundingNote: "Rounded to the nearest minute.",
      factors: [
        {
          key: "d",
          label: "Marathon distance",
          unit: "km",
          value: 42.195,
          source: "World Athletics",
        },
      ],
      formula: "d / 5 * 60",
    },
  ],
};

/** An in-memory store whose crowd stats follow the same definitions as the SQL function. */
function memoryStore(): GuessStore & {
  rows: StoredGuess[];
  events: Set<string>;
} {
  const rows: StoredGuess[] = [];
  const events = new Set<string>();
  const share = (list: StoredGuess[], test: (row: StoredGuess) => boolean) =>
    list.length === 0 ? null : list.filter(test).length / list.length;
  return {
    rows,
    events,
    async insertEvent(playerId, launch, name) {
      events.add(`${playerId}:${launch}:${name}`);
    },
    async insertGuess(guess) {
      const taken = rows.some(
        (row) =>
          row.playerId === guess.playerId &&
          row.launch === guess.launch &&
          row.stage === guess.stage,
      );
      if (taken) return "duplicate";
      rows.push(guess);
      return "inserted";
    },
    async findGuess(playerId, launch, stage) {
      return (
        rows.find(
          (row) =>
            row.playerId === playerId &&
            row.launch === launch &&
            row.stage === stage,
        ) ?? null
      );
    },
    async crowdStats(launch, stage, logErrorOfGuess): Promise<Crowd> {
      const onStage = rows.filter(
        (row) => row.launch === launch && row.stage === stage,
      );
      const unhinted = onStage.filter((row) => row.hints.length === 0);
      return {
        players: onStage.length,
        unhintedPlayers: unhinted.length,
        closeShare:
          share(
            unhinted,
            (row) => row.exact || row.logError <= Math.log(1.1),
          ) ?? 0,
        percentile:
          logErrorOfGuess === null
            ? null
            : (share(unhinted, (row) => row.logError > logErrorOfGuess) ?? 0),
      };
    },
  };
}

let store: ReturnType<typeof memoryStore>;
let dependencies: Dependencies;

beforeEach(() => {
  store = memoryStore();
  dependencies = {
    store,
    loadQuestionSet: async (launch) => (launch === 3 ? SET : null),
  };
});

const guess = (
  body: Record<string, unknown>,
  playerId: string | null = PLAYER,
) =>
  handleGuess(
    { playerId, body: { launch: 3, stage: 1, ...body }, now: NOW },
    dependencies,
  );

describe("launch numbers", () => {
  it("are playable the day before and after today's, for runs across midnight and fast clocks", () => {
    expect(isPlayableLaunch(2, NOW)).toBe(true);
    expect(isPlayableLaunch(3, NOW)).toBe(true);
    expect(isPlayableLaunch(4, NOW)).toBe(true);
    expect(isPlayableLaunch(1, NOW)).toBe(false);
    expect(isPlayableLaunch(5, NOW)).toBe(false);
  });
});

describe("logError", () => {
  it("treats 2× too high and 2× too low the same", () => {
    expect(logError(200, 100)).toBeCloseTo(logError(50, 100));
    expect(logError(100, 100)).toBe(0);
  });
});

describe("parseGuessRequest", () => {
  const valid = { launch: 3, stage: 1, guess: 500 };
  it("accepts a valid guess, which without hints took none", () => {
    expect(parseGuessRequest(valid)).toEqual({ ...valid, hints: [] });
  });
  it("keeps each hint once, in one order", () => {
    const hints = ["setup", "term", "setup"];
    expect(parseGuessRequest({ ...valid, hints })).toEqual({
      ...valid,
      hints: ["term", "setup"],
    });
  });
  it("ignores the band and assumptions an older page may still send", () => {
    expect(parseGuessRequest({ ...valid, assumptions: { d: 42 } })).toEqual({
      ...valid,
      hints: [],
    });
  });
  it.each([
    ["a non-object", "nope"],
    ["a fractional launch", { ...valid, launch: 1.5 }],
    ["stage 6", { ...valid, stage: 6 }],
    ["a zero guess", { ...valid, guess: 0 }],
    ["an infinite guess", { ...valid, guess: Infinity }],
    ["a string guess", { ...valid, guess: "500" }],
    ["an unknown hint", { ...valid, hints: ["term", "answer"] }],
    ["hints that aren't a list", { ...valid, hints: "term" }],
    ["null hints", { ...valid, hints: null }],
  ])("rejects %s", (_, body) => {
    expect(typeof parseGuessRequest(body)).toBe("string");
  });
});

describe("POST /api/guess", () => {
  it("scores on the server and returns the crowd including this guess", async () => {
    const result = await guess({ guess: 506 });
    expect(result).toEqual({
      status: 200,
      body: {
        hit: true,
        exact: true,
        points: 1250,
        crowd: {
          players: 1,
          unhintedPlayers: 1,
          closeShare: 1,
          percentile: 0,
        },
      },
    });
    expect(store.rows[0]).toMatchObject({
      questionId: "marathon-walk",
      hit: true,
      points: 1250,
    });
  });

  it("ignores any score the client claims", async () => {
    const result = await guess({ guess: 100, points: 1250, hit: true });
    expect(result.status).toBe(200);
    // 100 for an answer of 506 is 5× low: scrubbed, with a little fuel for trying.
    expect(result.body).toMatchObject({ hit: false, exact: false, points: 67 });
  });

  it("ranks a guess against the crowd", async () => {
    await guess({ guess: 300 }, OTHER_PLAYER);
    const result = await guess({ guess: 500 });
    expect(result.body).toMatchObject({
      crowd: { players: 2, percentile: 0.5 },
    });
  });

  it("refuses a second submission and returns what was stored", async () => {
    await guess({ guess: 506 });
    const second = await guess({ guess: 100 });
    expect(second.status).toBe(409);
    expect(second.body).toMatchObject({
      error: "already-submitted",
      result: { hit: true, exact: true, points: 1250 },
      crowd: { players: 1 },
    });
    expect(store.rows).toHaveLength(1);
  });

  it("ranks a second submission by the guess just made, not the one recorded", async () => {
    await guess({ guess: 300 }, OTHER_PLAYER);
    await guess({ guess: 506 });
    const wayOff = await guess({ guess: 5 });
    expect(wayOff.status).toBe(409);
    expect(wayOff.body).toMatchObject({ crowd: { players: 2, percentile: 0 } });
  });

  it("scores a hinted guess for less, and doesn't rank it", async () => {
    await guess({ guess: 300 }, OTHER_PLAYER);
    const hinted = await guess({ guess: 506, hints: ["setup", "term"] });
    expect(hinted.body).toEqual({
      hit: true,
      exact: true,
      points: 425,
      crowd: {
        players: 2,
        unhintedPlayers: 1,
        closeShare: 0,
        percentile: null,
      },
    });
    expect(store.rows[1]).toMatchObject({
      points: 425,
      hints: ["term", "setup"],
    });
    const again = await guess({ guess: 506, hints: ["term"] });
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({
      result: { points: 425 },
      crowd: { percentile: null },
    });
  });

  it("needs a UUID player id", async () => {
    expect((await guess({ guess: 1 }, null)).status).toBe(400);
    expect((await guess({ guess: 1 }, "me")).status).toBe(400);
  });

  it("rejects an invalid body", async () => {
    const result = await guess({ guess: -1 });
    expect(result).toMatchObject({
      status: 400,
      body: { error: "invalid-request" },
    });
  });

  it("refuses a launch nobody is playing today", async () => {
    const result = await handleGuess(
      {
        playerId: PLAYER,
        body: { launch: 9, stage: 1, guess: 1 },
        now: NOW,
      },
      dependencies,
    );
    expect(result).toMatchObject({
      status: 403,
      body: { error: "launch-not-playable" },
    });
  });

  it("answers 404 for a stage the set does not have", async () => {
    const result = await guess({ stage: 2, guess: 1 });
    expect(result).toMatchObject({ status: 404, body: { error: "not-found" } });
  });
});

describe("GET /api/crowd", () => {
  it("returns every stage's crowd without a percentile", async () => {
    await guess({ guess: 506 });
    const result = await handleCrowd({ launch: "3", now: NOW }, dependencies);
    expect(result).toEqual({
      status: 200,
      body: {
        launch: 3,
        stages: [
          {
            stage: 1,
            players: 1,
            unhintedPlayers: 1,
            closeShare: 1,
          },
        ],
      },
    });
  });

  it.each([null, "", "abc", "0", "1.5"])(
    "rejects launch %j",
    async (launch) => {
      expect(
        (await handleCrowd({ launch, now: NOW }, dependencies)).status,
      ).toBe(400);
    },
  );

  it("refuses a launch that has not started", async () => {
    expect(
      (await handleCrowd({ launch: "5", now: NOW }, dependencies)).status,
    ).toBe(403);
  });

  it("answers 404 for a launch with no set", async () => {
    expect(
      (await handleCrowd({ launch: "2", now: NOW }, dependencies)).status,
    ).toBe(404);
  });
});

describe("POST /api/event", () => {
  const event = (body: unknown, playerId: string | null = PLAYER) =>
    handleEvent({ playerId, body, now: NOW }, dependencies);

  it("records an event once per player and launch", async () => {
    expect(await event({ launch: 3, name: "launch_opened" })).toEqual({
      status: 200,
      body: { recorded: true },
    });
    await event({ launch: 3, name: "launch_opened" });
    await event({ launch: 1, name: "replay_opened" });
    expect([...store.events]).toEqual([
      `${PLAYER}:3:launch_opened`,
      `${PLAYER}:1:replay_opened`,
    ]);
  });

  it.each([
    ["an unknown name", { launch: 3, name: "clicked_everything" }],
    ["a missing launch", { name: "launch_opened" }],
    ["a non-object", "launch_opened"],
  ])("rejects %s", async (_, body) => {
    expect((await event(body)).status).toBe(400);
  });

  it("needs a UUID player id", async () => {
    expect(
      (await event({ launch: 3, name: "launch_opened" }, null)).status,
    ).toBe(400);
  });

  it("refuses a launch that has not started", async () => {
    expect((await event({ launch: 9, name: "launch_opened" })).status).toBe(
      403,
    );
  });
});

describe("POST /api/error", () => {
  const REPORT: ClientErrorReport = {
    message: "TypeError: Load failed",
    stack: "at measure",
    route: "/?launch=3",
    userAgent: "iPhone",
    appVersion: "abc1234",
  };
  const send = async (body: unknown) => {
    const stored: ClientErrorReport[] = [];
    const result = await handleClientError(
      { body },
      { store: { insertClientError: async (r) => void stored.push(r) } },
    );
    return { result, stored };
  };

  it("stores the report", async () => {
    const { result, stored } = await send(REPORT);
    expect(result).toEqual({ status: 200, body: { recorded: true } });
    expect(stored).toEqual([REPORT]);
  });

  it("cuts every field to its limit, and keeps nothing it wasn't asked for", async () => {
    const huge = Object.fromEntries(
      [...Object.keys(REPORT), "extra"].map((key) => [key, "x".repeat(9999)]),
    );
    const { stored } = await send(huge);
    expect(
      Object.fromEntries(
        Object.entries(stored[0]).map(([key, value]) => [key, value.length]),
      ),
    ).toEqual(CLIENT_ERROR_LIMITS);
  });

  it("stores text Postgres would refuse without the characters it refuses", async () => {
    const { stored } = await send({ ...REPORT, message: "a\0b\ud83d" });
    expect(stored[0].message).toBe("ab\ufffd");
    // An emoji cut in half by the limit.
    const cut = "x".repeat(CLIENT_ERROR_LIMITS.message - 1) + "🚀";
    const { stored: cutStored } = await send({ ...REPORT, message: cut });
    expect(cutStored[0].message.endsWith("x\ufffd")).toBe(true);
  });

  it("leaves out a field that isn't text", async () => {
    const { stored } = await send({ ...REPORT, stack: { a: 1 }, route: null });
    expect(stored[0]).toMatchObject({ stack: "", route: "" });
  });

  it.each([
    ["a non-object", "boom"],
    ["null", null],
    ["a list", [REPORT]],
    ["no message", { stack: "x" }],
    ["a blank message", { ...REPORT, message: " " }],
  ])("rejects %s", async (_, body) => {
    const { result, stored } = await send(body);
    expect(result.status).toBe(400);
    expect(stored).toEqual([]);
  });
});
