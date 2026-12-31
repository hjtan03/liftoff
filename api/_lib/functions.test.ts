import { readdirSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { launchNumberAt } from "../../src/questions/schedule.js";
import { POST as postError } from "../error.js";
import { POST as postEvent } from "../event.js";
import { GET as getCrowd } from "../crowd.js";
import { POST as postGuess } from "../guess.js";
import { loadQuestionSet } from "./questionSets.js";

/**
 * The deployed functions from a Request to a Response, with the real rules
 * and the real question files, over a stand-in for Supabase that keeps rows
 * in memory and enforces the tables' primary keys.
 */

type Row = Record<string, unknown>;
type Result = {
  data?: unknown;
  error: { message: string; code?: string } | null;
};

const database = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  /** Set to make every query fail with this message. */
  outage: null as string | null,
  clients: [] as unknown[][],
}));

const PRIMARY_KEYS: Record<string, string[]> = {
  players: ["player_id"],
  guesses: ["player_id", "launch", "stage"],
  events: ["player_id", "launch", "name"],
};

vi.mock("@supabase/supabase-js", () => {
  const settle = (work: () => Result): Promise<Result> =>
    Promise.resolve(
      database.outage ? { error: { message: database.outage } } : work(),
    );
  const rowsOf = (table: string) => (database.tables[table] ??= []);
  const isTaken = (table: string, row: Row) =>
    table in PRIMARY_KEYS &&
    rowsOf(table).some((other) =>
      PRIMARY_KEYS[table].every((key) => other[key] === row[key]),
    );
  const from = (table: string) => ({
    insert: (row: Row) =>
      settle(() => {
        if (isTaken(table, row))
          return { error: { message: "duplicate key", code: "23505" } };
        rowsOf(table).push(row);
        return { error: null };
      }),
    upsert: (row: Row, options: { ignoreDuplicates: boolean }) =>
      settle(() => {
        if (!isTaken(table, row)) rowsOf(table).push(row);
        else if (!options.ignoreDuplicates)
          return { error: { message: "would overwrite" } };
        return { error: null };
      }),
    select: () => {
      const wanted: Row = {};
      const query = {
        eq(column: string, value: unknown) {
          wanted[column] = value;
          return query;
        },
        maybeSingle: () =>
          settle(() => ({
            data:
              rowsOf(table).find((row) =>
                Object.entries(wanted).every(
                  ([key, value]) => row[key] === value,
                ),
              ) ?? null,
            error: null,
          })),
      };
      return query;
    },
  });
  /** What crowd_stats() in supabase/migrations/ works out. */
  const rpc = (
    name: string,
    args: { p_launch: number; p_stage: number; p_log_error: number | null },
  ) =>
    settle(() => {
      if (name !== "crowd_stats") return { error: { message: `no ${name}` } };
      const onStage = rowsOf("guesses").filter(
        (row) => row.launch === args.p_launch && row.stage === args.p_stage,
      );
      const misses = onStage
        .filter((row) => (row.hints as string[]).length === 0)
        .map((row) => row.log_error as number);
      const share = (count: number) =>
        misses.length ? count / misses.length : 0;
      const miss = args.p_log_error;
      return {
        data: {
          players: onStage.length,
          unhintedPlayers: misses.length,
          closeShare: share(misses.filter((m) => m <= Math.log(1.1)).length),
          percentile:
            miss === null ? null : share(misses.filter((m) => m > miss).length),
        },
        error: null,
      };
    });
  return {
    createClient: (...settings: unknown[]) => {
      database.clients.push(settings);
      return { from, rpc };
    },
  };
});

const PLAYER = "11111111-1111-4111-8111-111111111111";
const OTHER_PLAYER = "22222222-2222-4222-8222-222222222222";
const LAUNCH_3 = new Date("2027-01-03T17:00:00Z");

const post = (body: unknown, playerId: string | null = PLAYER) =>
  new Request("https://liftoff.test/api", {
    method: "POST",
    headers: playerId === null ? {} : { "x-player-id": playerId },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

beforeEach(() => {
  database.tables = {};
  database.outage = null;
  vi.stubEnv("SUPABASE_URL", "https://database.test");
  vi.stubEnv("SUPABASE_SECRET_KEY", "a-secret-key");
  vi.useFakeTimers({ now: LAUNCH_3, toFake: ["Date"] });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("POST /api/guess", () => {
  it("scores the guess from the published question, stores it, and answers with the crowd", async () => {
    const response = await postGuess(
      post({ launch: 1 + 2, stage: 1, guess: 1 }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const set = await loadQuestionSet(3);
    expect(database.tables.players).toEqual([{ player_id: PLAYER }]);
    expect(database.tables.guesses).toEqual([
      expect.objectContaining({
        player_id: PLAYER,
        launch: 3,
        stage: 1,
        question_id: set?.questions[0].id,
        guess: 1,
      }),
    ]);
    expect(await response.json()).toMatchObject({
      hit: false,
      exact: false,
      crowd: { players: 1, percentile: 0 },
    });
  });

  it("keeps one of two submissions sent at once, and never replaces it", async () => {
    const guess = (value: number) =>
      postGuess(post({ launch: 3, stage: 1, guess: value }));
    const responses = await Promise.all([guess(10), guess(20)]);
    expect(responses.map((response) => response.status).sort()).toEqual([
      200, 409,
    ]);
    // Either may get there first.
    const kept = database.tables.guesses[0].guess;
    expect([10, 20]).toContain(kept);
    const again = await guess(30);
    expect(again.status).toBe(409);
    expect(await again.json()).toMatchObject({
      error: "already-submitted",
      crowd: { players: 1 },
    });
    expect(database.tables.guesses).toHaveLength(1);
    expect(database.tables.guesses[0].guess).toBe(kept);
  });

  it("stores the hints taken, and none for a page that doesn't send them", async () => {
    const body = { launch: 3, stage: 1, guess: 10 };
    await postGuess(post({ ...body, hints: ["numbers"] }));
    await postGuess(post(body, OTHER_PLAYER));
    expect(database.tables.guesses.map((row) => row.hints)).toEqual([
      ["numbers"],
      [],
    ]);
    const again = await postGuess(post(body));
    expect(await again.json()).toMatchObject({
      crowd: { players: 2, unhintedPlayers: 1 },
    });
  });

  it("counts two players apart", async () => {
    await postGuess(post({ launch: 3, stage: 1, guess: 10 }));
    const second = await postGuess(
      post({ launch: 3, stage: 1, guess: 10 }, OTHER_PLAYER),
    );
    expect(await second.json()).toMatchObject({ crowd: { players: 2 } });
  });
});

describe("GET /api/crowd", () => {
  it("counts every stage of a launch", async () => {
    await postGuess(post({ launch: 3, stage: 2, guess: 10 }));
    const response = await getCrowd(
      new Request("https://liftoff.test/api/crowd?launch=3"),
    );
    expect(response.status).toBe(200);
    const { launch, stages } = (await response.json()) as {
      launch: number;
      stages: { stage: number; players: number }[];
    };
    expect(launch).toBe(3);
    expect(stages.map(({ stage, players }) => [stage, players])).toEqual([
      [1, 0],
      [2, 1],
      [3, 0],
      [4, 0],
      [5, 0],
    ]);
  });
  it("needs a launch", async () => {
    const response = await getCrowd(
      new Request("https://liftoff.test/api/crowd"),
    );
    expect(response.status).toBe(400);
  });
});

describe("POST /api/event", () => {
  it("keeps one of each event a player and launch", async () => {
    const send = () => postEvent(post({ launch: 3, name: "result_shared" }));
    expect((await send()).status).toBe(200);
    expect((await send()).status).toBe(200);
    expect(database.tables.events).toEqual([
      { player_id: PLAYER, launch: 3, name: "result_shared" },
    ]);
  });
});

describe("POST /api/error", () => {
  it("stores the report under the table's column names, with no player", async () => {
    const response = await postError(
      post({
        message: "TypeError: x",
        stack: "at y",
        route: "/",
        userAgent: "Safari",
        appVersion: "abc1234",
      }),
    );
    expect(response.status).toBe(200);
    expect(database.tables.client_errors).toEqual([
      {
        message: "TypeError: x",
        stack: "at y",
        route: "/",
        user_agent: "Safari",
        app_version: "abc1234",
      },
    ]);
  });
});

describe("every function", () => {
  const VALID = {
    guess: () => postGuess(post({ launch: 3, stage: 1, guess: 5 })),
    event: () => postEvent(post({ launch: 3, name: "result_shared" })),
    error: () => postError(post({ message: "m" })),
    crowd: () =>
      getCrowd(new Request("https://liftoff.test/api/crowd?launch=3")),
  };
  it("is checked here", () => {
    const deployed = readdirSync("api")
      .filter((file) => file.endsWith(".ts"))
      .map((file) => file.replace(".ts", ""));
    expect(Object.keys(VALID).sort()).toEqual(deployed.sort());
  });
  it.each(Object.entries(VALID))(
    "%s answers 500 without the cause when the database is down, and logs it",
    async (_, call) => {
      database.outage = "password authentication failed";
      const response = await call();
      expect(response.status).toBe(500);
      expect(await response.text()).not.toContain("password");
      expect(console.error).toHaveBeenCalledWith(
        expect.objectContaining({ message: database.outage }),
      );
    },
  );
  it.each([
    ["guess", postGuess],
    ["event", postEvent],
    ["error", postError],
  ])("%s refuses a body that isn't a JSON object", async (_, call) => {
    for (const body of ["", "{", "null", "[]", '"text"', "7"])
      expect((await call(post(body))).status, body).toBe(400);
    expect(database.tables).toEqual({});
  });
  it.each([
    ["guess", () => postGuess(post({ launch: 3, stage: 1, guess: 5 }, null))],
    [
      "event",
      () => postEvent(post({ launch: 3, name: "result_shared" }, "me")),
    ],
  ])("%s needs a real player id", async (_, call) => {
    expect((await call()).status).toBe(400);
    expect(database.tables).toEqual({});
  });
});

describe("the database client", () => {
  it("is made once, with the secret key and no saved session", async () => {
    await postError(post({ message: "one" }));
    await postError(post({ message: "two" }));
    expect(database.clients).toHaveLength(1);
    expect(database.clients[0]).toEqual([
      "https://database.test",
      "a-secret-key",
      { auth: { persistSession: false, autoRefreshToken: false } },
    ]);
  });
  it("says which settings are missing, in the log only", async () => {
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    vi.resetModules();
    const { POST } = await import("../error.js");
    const response = await POST(post({ message: "m" }));
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("SUPABASE");
    expect(console.error).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "SUPABASE_URL and SUPABASE_SECRET_KEY must be set",
      }),
    );
  });
});

describe("loadQuestionSet", () => {
  it("reads today's published file", async () => {
    const launch = launchNumberAt(new Date());
    expect((await loadQuestionSet(launch))?.id).toBe("003");
  });
  it("gives null for a launch with no file", async () => {
    expect(await loadQuestionSet(9999)).toBeNull();
  });
});
