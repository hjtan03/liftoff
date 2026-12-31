import { useEffect, useRef, useState } from "react";
import { formatNumber } from "../game/numbers";
import { type HintKind, HINTS, maxStagePoints } from "../game/scoring";
import { offeredHints } from "../game/state";
import type { LoadedQuestion } from "../questions/source";
import { sfx } from "../sound";
import { FactorValue } from "./FactorValue";

/** The panel's id, for the button that opens it. */
export const HINT_PANEL_ID = "hints";

type Props = {
  question: LoadedQuestion;
  taken: readonly HintKind[];
  /** Whether the hints not taken yet are on offer; the ones taken show either way. */
  isOpen: boolean;
  onTake: (kind: HintKind) => void;
  onClose: () => void;
};

/**
 * The hints for the stage being asked, under the question: what each costs,
 * then what it says once tapped, and the most the stage can still earn.
 * Focus comes here when it opens and goes to each hint as it is revealed, so
 * a keyboard or a screen reader follows along.
 */
export function HintPanel({ question, taken, isOpen, onTake, onClose }: Props) {
  const panelRef = useRef<HTMLElement>(null);
  const revealedRef = useRef<HTMLDivElement>(null);
  const [justTaken, setJustTaken] = useState<HintKind | null>(null);
  useEffect(() => {
    if (isOpen) panelRef.current?.focus();
  }, [isOpen]);
  useEffect(() => {
    if (justTaken) revealedRef.current?.focus();
  }, [justTaken]);

  const kinds = offeredHints(question);
  const offers = isOpen ? kinds.filter((kind) => !taken.includes(kind)) : [];
  return (
    <section
      className="card hints"
      id={HINT_PANEL_ID}
      ref={panelRef}
      tabIndex={-1}
      aria-label="Hints"
      onKeyDown={(event) => {
        if (event.key === "Escape" && isOpen) onClose();
      }}
    >
      <p className="hints-top" role="status">
        <span className="label">Hints</span>
        <span className="note">
          Most you can earn:{" "}
          <b className="num">{formatNumber(maxStagePoints(taken))}</b>
        </span>
      </p>
      {kinds
        .filter((kind) => taken.includes(kind))
        .map((kind) => (
          <div
            key={kind}
            className="hint-text"
            ref={kind === justTaken ? revealedRef : undefined}
            tabIndex={-1}
          >
            <h2 className="label">{HINTS[kind].name}</h2>
            <HintText question={question} kind={kind} />
          </div>
        ))}
      {offers.length > 0 && (
        <div className="hint-offers">
          {offers.map((kind) => (
            <button
              key={kind}
              type="button"
              className="hint-offer"
              onClick={() => {
                sfx.tick();
                setJustTaken(kind);
                onTake(kind);
              }}
            >
              <span>{HINTS[kind].name}</span>{" "}
              <span className="hint-cost">{costText(kind)}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

/** "−40% fuel, no exact bonus" */
function costText(kind: HintKind): string {
  const { keepsPercent, keepsExactBonus } = HINTS[kind];
  return `−${100 - keepsPercent}% fuel${keepsExactBonus ? "" : ", no exact bonus"}`;
}

function HintText({
  question,
  kind,
}: {
  question: LoadedQuestion;
  kind: HintKind;
}) {
  if (kind !== "numbers") return <p>{question.hints?.[kind]}</p>;
  const { factors = [], conversions = [] } = question.hints?.numbers ?? {};
  return (
    <ul>
      {question.factors
        .filter(({ key }) => factors.includes(key))
        .map((factor) => (
          <li key={factor.key}>
            <FactorValue factor={factor} />
          </li>
        ))}
      {conversions.map((conversion) => (
        <li key={conversion} className="num">
          {conversion}
        </li>
      ))}
    </ul>
  );
}
