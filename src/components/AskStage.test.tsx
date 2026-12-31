// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { type ComponentProps, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { PUBLISHED_SET, setUpPage } from "../testing/page";
import { AskStage } from "./AskStage";

setUpPage();

const onFire = vi.fn<(guess: number) => void>();

/** The stage with the answer kept as the game keeps it. */
function Stage(props: Partial<ComponentProps<typeof AskStage>>) {
  const [text, setText] = useState("");
  return (
    <AskStage
      question={PUBLISHED_SET.questions[0]}
      stageNumber={1}
      guessText={text}
      isCalculatorOpen={false}
      isScratchPadOpen={false}
      hasHints
      hintsTaken={[]}
      isHintPanelOpen={false}
      onGuessTextChange={setText}
      onFire={onFire}
      onToggleCalculator={() => {}}
      onToggleScratchPad={() => {}}
      onToggleHints={() => {}}
      {...props}
    />
  );
}
const answerField = () => screen.getByRole<HTMLInputElement>("textbox");
const type = (value: string) =>
  fireEvent.change(answerField(), { target: { value } });
const fireButton = () =>
  screen.getByRole<HTMLButtonElement>("button", { name: "Fire stage 1" });

describe("AskStage", () => {
  it("fires the number typed, by button or Enter", () => {
    onFire.mockClear();
    render(<Stage />);
    type("4.2k");
    fireEvent.click(fireButton());
    fireEvent.keyDown(answerField(), { key: "Enter" });
    expect(onFire.mock.calls).toEqual([[4200], [4200]]);
  });

  it.each(["abc", "-5", "0", "1e5", "9".repeat(400)])(
    "says what is wrong with %.10s and won't fire it",
    (text) => {
      onFire.mockClear();
      render(<Stage />);
      type(text);
      expect(screen.getByText(/Enter a positive number/)).toBeTruthy();
      expect(fireButton().disabled).toBe(true);
      fireEvent.keyDown(answerField(), { key: "Enter" });
      expect(onFire).not.toHaveBeenCalled();
    },
  );

  it("waits without complaint while nothing is typed", () => {
    render(<Stage />);
    type("  ");
    expect(screen.queryByText(/Enter a positive number/)).toBeNull();
    expect(fireButton().disabled).toBe(true);
  });

  it("is ready to type in with a mouse, and leaves a touch screen's keyboard shut", () => {
    const { unmount } = render(<Stage />);
    expect(document.activeElement).toBe(answerField());
    unmount();
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    render(<Stage />);
    expect(document.activeElement).not.toBe(answerField());
  });

  it("says whether the tools it opens are open", () => {
    render(<Stage isCalculatorOpen />);
    const expanded = (name: string) =>
      screen.getByRole("button", { name }).getAttribute("aria-expanded");
    expect(expanded("Calculator")).toBe("true");
    expect(expanded("Scratch pad")).toBe("false");
    expect(expanded("Hint")).toBe("false");
  });

  it("has no Hint button for a question without hints", () => {
    render(<Stage hasHints={false} />);
    expect(screen.queryByRole("button", { name: "Hint" })).toBeNull();
  });
});
