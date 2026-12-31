// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { scoreGuess } from "../game/scoring";
import { LOADED_SET, noonOfLaunch, setUpPage } from "../testing/page";
import { LaunchReport } from "./LaunchReport";

setUpPage();

/** The results of guessing this many times too high at each stage. */
const resultsOf = (factors: number[]) =>
  LOADED_SET.questions.map(({ answer }, index) => ({
    ...scoreGuess({ answer, guess: answer * factors[index] }),
    notes: "",
    hints: [],
  }));
const onShared = vi.fn();
const onRestart = vi.fn();
const report = (props: Partial<ComponentProps<typeof LaunchReport>> = {}) => (
  <LaunchReport
    launchNumber="001"
    questions={LOADED_SET.questions}
    stageResults={resultsOf([1, 1, 1, 1, 1])}
    streak={{ current: 3, best: 7, played: 12 }}
    hasPulledBack
    onRestart={onRestart}
    onShared={onShared}
    {...props}
  />
);
const PERFECT_SHARE_TEXT =
  "🚀 Liftoff #001 🎯🎯🎯🎯🎯\nReached Neptune · 6,250 / 6,250 fuel\nhttps://dailyliftoff.app";
const copy = () =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Copy result" }));
  });

beforeEach(() => {
  onShared.mockClear();
  onRestart.mockClear();
});

describe("LaunchReport", () => {
  it("copies the result: the grid, the destination, the fuel and the address", async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    render(report());
    await copy();
    expect(writeText).toHaveBeenCalledWith(PERFECT_SHARE_TEXT);
    expect(document.querySelector(".share")?.textContent).toBe(
      PERFECT_SHARE_TEXT,
    );
    expect(screen.getByRole("status").textContent).toBe("Copied.");
    expect(onShared).toHaveBeenCalledTimes(1);
  });

  it("gives each tier its own mark in the grid", () => {
    render(report({ stageResults: resultsOf([1, 1.05, 1.4, 2.5, 9]) }));
    expect(document.querySelector(".share")?.textContent).toContain(
      "🎯🟢🟡🟠🔴",
    );
  });

  it("marks a stage flown with a hint, and explains the mark", () => {
    const [first, ...rest] = resultsOf([1, 1.05, 1.4, 2.5, 9]);
    render(report({ stageResults: [{ ...first, hints: ["term"] }, ...rest] }));
    expect(document.querySelector(".share")?.textContent).toContain(
      "🎯💡🟢🟡🟠🔴",
    );
    expect(screen.getAllByRole("img", { name: "With hints:" })).toHaveLength(1);
    expect(screen.getByText(/💡 with a hint/)).toBeTruthy();
  });

  it.each([
    ["missing", {}],
    [
      "refused",
      { clipboard: { writeText: () => Promise.reject(new Error("no")) } },
    ],
  ])(
    "with the clipboard %s, copies the old way or selects the text",
    async (_, navigator) => {
      vi.stubGlobal("navigator", navigator);
      const execCommand = vi.fn(() => true);
      Object.assign(document, { execCommand });
      render(report());
      await copy();
      expect(execCommand).toHaveBeenCalledWith("copy");
      expect(screen.getByRole("status").textContent).toBe("Copied.");

      execCommand.mockReturnValue(false);
      await copy();
      expect(getSelection()?.toString()).toBe(PERFECT_SHARE_TEXT);
      expect(screen.getByRole("status").textContent).toMatch(/^Selected/);
    },
  );

  it("says how far the rocket got, even nowhere", () => {
    const { rerender } = render(report());
    expect(
      screen.getByText("4.5 billion km from Earth on 6,250 fuel."),
    ).toBeTruthy();
    rerender(report({ stageResults: resultsOf([1e6, 1e6, 1e6, 1e6, 1e6]) }));
    expect(screen.getByRole("heading").textContent).toBe(
      "Reached the launch pad",
    );
    expect(
      screen.getByText("0 fuel wasn’t enough to leave the pad."),
    ).toBeTruthy();
  });

  it("holds the tally back until the camera has pulled back, with focus on the destination", () => {
    render(report({ hasPulledBack: false }));
    expect(document.activeElement?.textContent).toBe("Reached Neptune");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows the streak for today, and none for a replay", () => {
    const { rerender } = render(report());
    expect(document.querySelector(".streak")?.textContent).toBe(
      "Streak 3 · Best 7 · Launches flown 12",
    );
    rerender(report({ streak: null }));
    expect(document.querySelector(".streak")?.textContent).toContain(
      "doesn’t count toward your streak",
    );
  });

  it("offers past launches once there are some", () => {
    const { unmount } = render(report());
    expect(screen.queryByText("Fly past launches")).toBeNull();
    unmount();
    vi.setSystemTime(noonOfLaunch(2));
    render(report());
    expect(screen.getByText("Fly past launches").getAttribute("href")).toBe(
      "/?archive",
    );
  });

  it("flies again when asked", () => {
    render(report());
    fireEvent.click(screen.getByRole("button", { name: "Fly it again" }));
    expect(onRestart).toHaveBeenCalledTimes(1);
  });
});
