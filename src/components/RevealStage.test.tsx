// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { scoreGuess } from "../game/scoring";
import { sfx } from "../sound";
import { LOADED_SET, setUpPage } from "../testing/page";
import { RevealStage } from "./RevealStage";

setUpPage();

const question = LOADED_SET.questions[0];
const resultOf = (guess: number, notes = "") => ({
  ...scoreGuess({ answer: question.answer, guess }),
  notes,
});
const onNext = vi.fn();
const stage = (props: Partial<ComponentProps<typeof RevealStage>> = {}) => (
  <RevealStage
    question={question}
    stageNumber={1}
    result={resultOf(question.answer)}
    crowd={{ status: "unavailable" }}
    isReplay={false}
    isLastStage={false}
    isAnimating={false}
    onNext={onNext}
    {...props}
  />
);
const crowdLine = () => document.querySelector(".crowd")?.textContent;

beforeEach(() => {
  onNext.mockClear();
});

describe("RevealStage", () => {
  it.each([
    [1, "Docked."],
    [1.05, "Moonshot!"],
    [1.4, "In orbit."],
    [2.5, "Suborbital."],
    [9, "Scrubbed."],
  ])("gives a guess %d times the answer its verdict: %s", (factor, verdict) => {
    render(stage({ result: resultOf(question.answer * factor) }));
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(verdict);
  });

  it("shows the working: every factor with its source, the notes, and the answer", () => {
    render(stage({ result: resultOf(180, " 6 months of 30 days ") }));
    for (const factor of question.factors) {
      expect(screen.getAllByText(factor.source).length).toBeGreaterThan(0);
    }
    expect(screen.getByText("6 months of 30 days")).toBeTruthy();
    expect(document.querySelector(".round-note")?.textContent).toContain(
      `184 ${question.unit}`,
    );
  });

  it("shows nothing until the burn is over, then takes focus and chimes once", () => {
    const chime = vi.spyOn(sfx, "stageFired");
    const { rerender } = render(stage({ isAnimating: true }));
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    fireEvent.keyDown(document.body, { key: "Enter" });
    expect(onNext).not.toHaveBeenCalled();

    rerender(stage());
    expect(document.activeElement?.textContent).toBe("Docked.");
    expect(chime.mock.calls).toEqual([[4]]);
  });

  it("deflates at a scrub, and comes back from a refresh without a sound", () => {
    const chime = vi.spyOn(sfx, "stageFired");
    const wah = vi.spyOn(sfx, "misfire");
    const scrub = { result: resultOf(1) };
    const { rerender, unmount } = render(
      stage({ ...scrub, isAnimating: true }),
    );
    rerender(stage(scrub));
    expect(wah).toHaveBeenCalledTimes(1);
    unmount();
    render(stage(scrub));
    render(stage());
    expect(wah).toHaveBeenCalledTimes(1);
    expect(chime).not.toHaveBeenCalled();
  });

  it("goes on by Enter, but not a held one, one with a modifier, or one a button takes", () => {
    render(stage());
    fireEvent.keyDown(document.body, { key: "Enter", repeat: true });
    fireEvent.keyDown(document.body, { key: "Enter", metaKey: true });
    fireEvent.keyDown(document.body, { key: "a" });
    fireEvent.keyDown(screen.getByRole("button"), { key: "Enter" });
    expect(onNext).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: "Enter" });
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it("calls the way on after the last stage the flight report", () => {
    render(stage({ isLastStage: true }));
    fireEvent.click(screen.getByRole("button", { name: "Flight report" }));
    expect(onNext).toHaveBeenCalledTimes(1);
  });
});

describe("the crowd line", () => {
  const loaded = (
    players: number,
    closeShare: number,
    percentile: number | null,
  ) => ({
    status: "loaded" as const,
    crowd: { players, closeShare, percentile },
  });
  it("is left out when the server can't answer, and waits while it hasn't", () => {
    const { rerender } = render(stage());
    expect(crowdLine()).toMatch(/exact bonus\.$/);
    rerender(stage({ crowd: { status: "loading" } }));
    expect(crowdLine()).toContain("Checking the crowd…");
  });
  it("tells the first player so", () => {
    render(stage({ crowd: loaded(1, 1, 0) }));
    expect(crowdLine()).toContain("You’re the first to fly this stage today.");
  });
  it("gives the share that got close and how this guess compares", () => {
    render(stage({ crowd: loaded(1342, 0.206, 0.934) }));
    expect(crowdLine()).toContain(
      "21% of 1,342 players got within 10%, and you were closer than 93% of them.",
    );
  });
  it("speaks of launch day in a replay, and of nothing if nobody flew", () => {
    const { rerender } = render(
      stage({ isReplay: true, crowd: loaded(1, 0, null) }),
    );
    expect(crowdLine()).toContain(
      "On launch day, 0% of 1 player got within 10%.",
    );
    rerender(stage({ isReplay: true, crowd: loaded(0, 0, null) }));
    expect(crowdLine()).not.toContain("On launch day");
  });
});
