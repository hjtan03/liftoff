import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { LoadedQuestionSet } from "../questions/source";
import {
  archiveRunKey,
  HISTORY_STORAGE_KEY,
  isOldSaveKey,
  isRunKey,
  computeStreak,
  parseHistory,
  recordFinishedLaunch,
  restoreRun,
  RUN_STORAGE_KEY,
  serializeRun,
  summarizeSavedRun,
} from "./progress";
import { gameReducer, initialGameState } from "./state";

const QUESTION = {
  id: "q",
  category: "Everyday",
  prompt: "p",
  unit: "u",
  rounding: "round" as const,
  roundingNote: "n",
  factors: [{ key: "d", label: "D", unit: "km", value: 1, source: "s" }],
  formula: "d",
  hints: { term: "t", setup: "s" },
  answer: 100,
};
const SET: LoadedQuestionSet = { id: "007", questions: [QUESTION, QUESTION] };

function playedFirstStage() {
  let state = initialGameState(SET);
  state = gameReducer(state, { type: "notes-changed", text: "1 km" });
  state = gameReducer(state, { type: "stage-fired", guess: 100 });
  return state;
}

describe("restoreRun", () => {
  it("resumes a saved run of the same launch, settled", () => {
    const played = playedFirstStage();
    const restored = restoreRun(SET, serializeRun(played));
    expect(restored.stageResults).toEqual(played.stageResults);
    expect(restored.phase).toBe("reveal");
    expect(restored.animatingStageIndex).toBeNull();
  });

  it("resumes the scratch pad of a stage still being asked", () => {
    const noted = gameReducer(initialGameState(SET), {
      type: "notes-changed",
      text: "about 90",
    });
    const restored = restoreRun(SET, serializeRun(noted));
    expect(restored.phase).toBe("ask");
    expect(restored.notes).toBe("about 90");
  });

  it("resumes the hints taken, for the stage being asked and the ones flown", () => {
    let state = gameReducer(initialGameState(SET), {
      type: "hint-taken",
      kind: "setup",
    });
    expect(restoreRun(SET, serializeRun(state)).hints).toEqual(["setup"]);
    state = gameReducer(state, { type: "stage-fired", guess: 100 });
    const restored = restoreRun(SET, serializeRun(state));
    expect(restored.stageResults[0]).toMatchObject({
      points: 500,
      hints: ["setup"],
    });
  });

  it("resumes a run saved before there were hints, as having taken none", () => {
    const saved = JSON.parse(serializeRun(playedFirstStage()));
    delete saved.state.hints;
    delete saved.state.stageResults[0].hints;
    const restored = restoreRun(SET, JSON.stringify(saved));
    expect(restored.phase).toBe("reveal");
    expect(restored.hints).toEqual([]);
    expect(restored.stageResults[0]).toMatchObject({ points: 1250, hints: [] });
  });

  it.each([["cheat"], "setup", null, 1])(
    "starts over a run whose hints read %j",
    (hints) => {
      const saved = JSON.parse(serializeRun(playedFirstStage()));
      const inState = { ...saved, state: { ...saved.state, hints } };
      expect(restoreRun(SET, JSON.stringify(inState))).toEqual(
        initialGameState(SET),
      );
      saved.state.stageResults[0].hints = hints;
      expect(restoreRun(SET, JSON.stringify(saved))).toEqual(
        initialGameState(SET),
      );
      expect(summarizeSavedRun(JSON.stringify(saved))).toBeNull();
    },
  );

  it("starts over a run saved in the old format, with its confidence band", () => {
    const old = JSON.parse(serializeRun(playedFirstStage()));
    old.version = 1;
    expect(restoreRun(SET, JSON.stringify(old))).toEqual(initialGameState(SET));
  });

  it("starts fresh for another launch's run", () => {
    const saved = serializeRun(playedFirstStage());
    const restored = restoreRun({ ...SET, id: "008" }, saved);
    expect(restored).toEqual(initialGameState({ ...SET, id: "008" }));
  });

  it.each([
    ["nothing", null],
    ["broken JSON", "{"],
    ["a different format", JSON.stringify({ version: 99 })],
    [
      "a damaged stage result",
      (() => {
        const saved = JSON.parse(serializeRun(playedFirstStage()));
        delete saved.state.stageResults[0].tier;
        return JSON.stringify(saved);
      })(),
    ],
    [
      "a stage result with an unknown tier",
      (() => {
        const saved = JSON.parse(serializeRun(playedFirstStage()));
        saved.state.stageResults[0].tier = "constructor";
        return JSON.stringify(saved);
      })(),
    ],
    [
      "a finished run with a stage missing",
      serializeRun({ ...playedFirstStage(), phase: "done" }),
    ],
    [
      "a stage asked before the ones ahead of it were flown",
      serializeRun({ ...initialGameState(SET), stageIndex: 1 }),
    ],
    [
      "a stage out of range",
      serializeRun({ ...playedFirstStage(), stageIndex: 5 }),
    ],
  ])("starts fresh from %s", (_, saved) => {
    expect(restoreRun(SET, saved)).toEqual(initialGameState(SET));
  });
});

describe("history", () => {
  it("keeps the first result when a launch is replayed", () => {
    const once = recordFinishedLaunch({}, "007", { points: 900, grid: "🟢" });
    const twice = recordFinishedLaunch(once, "007", { points: 10, grid: "🔴" });
    expect(twice["007"].points).toBe(900);
  });

  it("drops damaged entries when reading back", () => {
    expect(
      parseHistory(
        JSON.stringify({ "003": { points: 5, grid: "🟢" }, x: {}, "4": 1 }),
      ),
    ).toEqual({ "003": { points: 5, grid: "🟢" } });
    expect(parseHistory("nope")).toEqual({});
  });
});

describe("computeStreak", () => {
  const finished = (...launches: number[]) =>
    Object.fromEntries(
      launches.map((launch) => [
        String(launch).padStart(3, "0"),
        { points: 1, grid: "" },
      ]),
    );

  it("counts consecutive finished launches up to today", () => {
    expect(computeStreak(finished(3, 4, 5), 5)).toEqual({
      current: 3,
      best: 3,
      played: 3,
    });
  });

  it("keeps the streak alive while today is still unplayed", () => {
    expect(computeStreak(finished(3, 4), 5).current).toBe(2);
  });

  it("resets after a missed launch but remembers the best", () => {
    expect(computeStreak(finished(1, 2, 3, 4, 7), 8)).toEqual({
      current: 1,
      best: 4,
      played: 5,
    });
    expect(computeStreak(finished(1, 2), 9).current).toBe(0);
  });

  it("is zero with no history", () => {
    expect(computeStreak({}, 1)).toEqual({ current: 0, best: 0, played: 0 });
  });
});

describe("archive runs", () => {
  it("are kept under their own key, apart from today's run", () => {
    expect(archiveRunKey("007")).toBe("liftoff.2027.archive.007");
    expect(archiveRunKey("007")).not.toBe(RUN_STORAGE_KEY);
  });

  it("are told apart from the history, and today's saves from the old ones", () => {
    const runs = [RUN_STORAGE_KEY, archiveRunKey("007")];
    const others = ["liftoff.sound", "liftoff.playerId", "liftoff.reloadedAt"];
    const old = ["liftoff.run", "liftoff.history", "liftoff.archive.007"];
    const all = [...runs, HISTORY_STORAGE_KEY, ...others, ...old];
    expect(all.filter(isRunKey)).toEqual(runs);
    expect(all.filter(isOldSaveKey)).toEqual(old);
  });

  it("summarize how far a saved run got, for the archive list", () => {
    const saved = JSON.stringify({
      version: 1,
      launchNumber: "002",
      stageCount: 5,
      state: {
        phase: "done",
        stageResults: [
          { emoji: "🎯", points: 1250 },
          { emoji: "🔴", points: 0 },
        ],
      },
    });
    expect(summarizeSavedRun(saved)).toEqual({
      grid: "🎯🔴",
      points: 1250,
      isFinished: true,
    });
  });

  it("mark the stages flown with a hint", () => {
    const hinted = gameReducer(initialGameState(SET), {
      type: "hint-taken",
      kind: "term",
    });
    const fired = gameReducer(hinted, { type: "stage-fired", guess: 100 });
    expect(summarizeSavedRun(serializeRun(fired))?.grid).toBe("🎯💡");
  });

  it("show nothing for a run with no revealed stage or an unreadable entry", () => {
    expect(summarizeSavedRun(null)).toBeNull();
    expect(summarizeSavedRun("{")).toBeNull();
    expect(
      summarizeSavedRun(
        JSON.stringify({ version: 1, state: { stageResults: [] } }),
      ),
    ).toBeNull();
  });
});

describe("a run saved and restored", () => {
  const guesses = fc
    .double({ min: -9, max: 15, noNaN: true })
    .map((exponent) => 10 ** exponent);
  const actions = fc.array(
    fc.oneof(
      fc.record({
        type: fc.constant("hint-taken" as const),
        kind: fc.constantFrom("term", "numbers", "setup"),
      }),
      fc.record({
        type: fc.constant("guess-text-changed" as const),
        text: fc.string({ unit: "grapheme" }),
      }),
      fc.record({
        type: fc.constant("notes-changed" as const),
        text: fc.string({ unit: "grapheme" }),
      }),
      fc.record({ type: fc.constant("stage-fired" as const), guess: guesses }),
      fc.record({ type: fc.constant("reveal-animation-finished" as const) }),
      fc.record({ type: fc.constant("next-stage" as const) }),
      fc.record({ type: fc.constant("game-restarted" as const) }),
    ),
    { maxLength: 40 },
  );
  it("comes back the same from anywhere a player can get to, settled", () => {
    fc.assert(
      fc.property(actions, (played) => {
        const state = played.reduce(gameReducer, initialGameState(SET));
        expect(restoreRun(SET, serializeRun(state))).toEqual({
          ...state,
          animatingStageIndex: null,
        });
      }),
    );
  });
  it("never throws or resumes something undrawable from a damaged entry", () => {
    const fresh = initialGameState(SET);
    fc.assert(
      fc.property(fc.oneof(fc.json(), fc.string()), (saved) => {
        expect(restoreRun(SET, saved)).toEqual(fresh);
        expect(summarizeSavedRun(saved)).toBeNull();
        expect(() => parseHistory(saved)).not.toThrow();
      }),
    );
  });
  it.each([1, 3, "2", null])("starts over a run of version %j", (version) => {
    const saved = JSON.parse(serializeRun(playedFirstStage()));
    expect(restoreRun(SET, JSON.stringify({ ...saved, version }))).toEqual(
      initialGameState(SET),
    );
  });
});
