import type { LoadedQuestion, LoadedQuestionSet } from "../questions/source";
import {
  HINT_KINDS,
  type HintKind,
  type ScoredGuess,
  scoreGuess,
} from "./scoring";

type GamePhase = "ask" | "reveal" | "done";

/** A revealed stage: the scored guess, whatever the player jotted on the scratch pad for it, and the hints they took. */
export type StageResult = ScoredGuess & { notes: string; hints: HintKind[] };

export type GameState = {
  launchNumber: string;
  questions: LoadedQuestion[];
  stageIndex: number;
  phase: GamePhase;
  guessText: string;
  /** The scratch pad for the stage being asked; it travels with the stage's result once fired. */
  notes: string;
  /** The hints taken for the stage being asked, in the order they were; they travel with its result too. */
  hints: HintKind[];
  stageResults: StageResult[];
  /** The stage whose burn is playing; its result stays hidden until the burn finishes. */
  animatingStageIndex: number | null;
};

export type GameAction =
  | { type: "guess-text-changed"; text: string }
  | { type: "notes-changed"; text: string }
  | { type: "hint-taken"; kind: HintKind }
  | { type: "stage-fired"; guess: number }
  | { type: "reveal-animation-finished" }
  | { type: "next-stage" }
  | { type: "game-restarted" };

/** The hints a question has to offer. */
export function offeredHints(question: LoadedQuestion): HintKind[] {
  return HINT_KINDS.filter((kind) => question.hints?.[kind] !== undefined);
}

/** A run on the pad, before its first stage. */
export function initialGameState(questionSet: LoadedQuestionSet): GameState {
  return {
    launchNumber: questionSet.id,
    questions: questionSet.questions,
    stageIndex: 0,
    phase: "ask",
    guessText: "",
    notes: "",
    hints: [],
    stageResults: [],
    animatingStageIndex: null,
  };
}

/** The rules of a run. An action that makes no sense where the run is changes nothing, so a double tap can't skip or refire a stage. */
export function gameReducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case "guess-text-changed":
      return { ...state, guessText: action.text };
    case "notes-changed":
      return { ...state, notes: action.text };
    case "hint-taken": {
      const isOffered = offeredHints(
        state.questions[state.stageIndex],
      ).includes(action.kind);
      if (state.phase !== "ask" || !isOffered) return state;
      if (state.hints.includes(action.kind)) return state;
      return { ...state, hints: [...state.hints, action.kind] };
    }
    case "stage-fired": {
      // A stage fires once: its first guess is the one that counts.
      if (state.phase !== "ask") return state;
      const answer = state.questions[state.stageIndex].answer;
      const stageResults = [...state.stageResults];
      stageResults[state.stageIndex] = {
        ...scoreGuess({ answer, guess: action.guess, hints: state.hints }),
        notes: state.notes,
        hints: state.hints,
      };
      return {
        ...state,
        phase: "reveal",
        guessText: "",
        stageResults,
        animatingStageIndex: state.stageIndex,
      };
    }
    case "reveal-animation-finished":
      return { ...state, animatingStageIndex: null };
    case "next-stage": {
      if (state.phase !== "reveal") return state;
      const isLastStage = state.stageIndex === state.questions.length - 1;
      if (isLastStage) return { ...state, phase: "done" };
      return {
        ...state,
        stageIndex: state.stageIndex + 1,
        phase: "ask",
        notes: "",
        hints: [],
      };
    }
    case "game-restarted":
      return initialGameState({
        id: state.launchNumber,
        questions: state.questions,
      });
  }
}

/** Each stage's result as the player has seen it: undefined until revealed, and while its reveal is still animating. */
export function shownStageResults(
  state: GameState,
): (StageResult | undefined)[] {
  return state.questions.map((_, index) =>
    index === state.animatingStageIndex ? undefined : state.stageResults[index],
  );
}
