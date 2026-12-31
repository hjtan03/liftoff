import { type Dispatch, useState } from "react";
import type { CrowdState } from "../api/client";
import { type GameAction, type GameState, offeredHints } from "../game/state";
import { AskStage, HINT_BUTTON_ID } from "./AskStage";
import { HintPanel } from "./HintPanel";
import { RevealStage } from "./RevealStage";

type Props = {
  game: GameState;
  dispatch: Dispatch<GameAction>;
  /** What the server said about this stage's crowd. */
  crowd: CrowdState;
  /** A replay of a past launch shows its launch-day crowd. */
  isReplay: boolean;
  onFire: (guess: number) => void;
  isCalculatorOpen: boolean;
  onToggleCalculator: () => void;
};

/** One stage: the question over the rocket wherever it has got to, the controls in the band below, then the reveal. */
export function StageScreen({
  game,
  dispatch,
  crowd,
  isReplay,
  onFire,
  isCalculatorOpen,
  onToggleCalculator,
}: Props) {
  const question = game.questions[game.stageIndex];
  const stageNumber = game.stageIndex + 1;
  const stageResult = game.stageResults[game.stageIndex];
  // The pad opens by itself when a refresh brings back notes already written.
  const [isScratchPadOpen, setScratchPadOpen] = useState(
    () => game.notes.trim() !== "",
  );
  /** The stage whose hints are on offer, so they are put away again when the next one comes up. */
  const [hintsOpenStage, setHintsOpenStage] = useState<number | null>(null);
  const isHintPanelOpen = hintsOpenStage === game.stageIndex;
  // Hints already paid for stay up until the stage is fired, whether or not the rest are on offer.
  const showsHints = isHintPanelOpen || game.hints.length > 0;

  if (game.phase === "reveal" && stageResult) {
    return (
      <RevealStage
        key={game.stageIndex}
        question={question}
        stageNumber={stageNumber}
        result={stageResult}
        crowd={crowd}
        isReplay={isReplay}
        isLastStage={game.stageIndex === game.questions.length - 1}
        isAnimating={game.animatingStageIndex === game.stageIndex}
        onNext={() => dispatch({ type: "next-stage" })}
      />
    );
  }

  return (
    <>
      <div className="sky-area">
        <div className={`overlay-area top${showsHints ? " with-hints" : ""}`}>
          <div className="overlay-stack">
            <section className="card prompt">
              <p className="qrow">
                <span className="stage-tag">Stage {stageNumber}</span>
                <span className="chip">{question.category}</span>
              </p>
              <h1 className="q">{question.prompt}</h1>
              <p className="round-note">{question.roundingNote}</p>
            </section>
            {showsHints && (
              <HintPanel
                key={game.stageIndex}
                question={question}
                taken={game.hints}
                isOpen={isHintPanelOpen}
                onTake={(kind) => dispatch({ type: "hint-taken", kind })}
                onClose={() => {
                  setHintsOpenStage(null);
                  document.getElementById(HINT_BUTTON_ID)?.focus();
                }}
              />
            )}
            {isScratchPadOpen && (
              <section className="card scratch" id="scratch-pad">
                <label className="label" htmlFor="scratch-pad-text">
                  Scratch pad
                </label>
                <textarea
                  id="scratch-pad-text"
                  className="scratch-text"
                  rows={4}
                  placeholder={
                    "Jot down the numbers you're assuming, e.g.\nmarathon ≈ 42 km, walking ≈ 5 km/h"
                  }
                  value={game.notes}
                  onChange={(event) =>
                    dispatch({
                      type: "notes-changed",
                      text: event.target.value,
                    })
                  }
                />
                <p className="note">
                  Your notes show again next to the real numbers after the
                  reveal.
                </p>
              </section>
            )}
          </div>
        </div>
      </div>
      <div className="ground">
        <AskStage
          question={question}
          stageNumber={stageNumber}
          guessText={game.guessText}
          isCalculatorOpen={isCalculatorOpen}
          isScratchPadOpen={isScratchPadOpen}
          hasHints={offeredHints(question).length > 0}
          hintsTaken={game.hints}
          isHintPanelOpen={isHintPanelOpen}
          onGuessTextChange={(text) =>
            dispatch({ type: "guess-text-changed", text })
          }
          onFire={onFire}
          onToggleCalculator={onToggleCalculator}
          onToggleScratchPad={() => setScratchPadOpen((open) => !open)}
          onToggleHints={() =>
            setHintsOpenStage(isHintPanelOpen ? null : game.stageIndex)
          }
        />
      </div>
    </>
  );
}
