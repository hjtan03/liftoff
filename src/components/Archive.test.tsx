// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  archiveRunKey,
  HISTORY_STORAGE_KEY,
  serializeRun,
} from "../game/progress";
import { type GameAction, gameReducer, initialGameState } from "../game/state";
import { LOADED_SET, noonOfLaunch, setUpPage } from "../testing/page";
import { Archive } from "./Archive";

setUpPage();

const runAfter = (id: string, stages: number) => {
  const actions = LOADED_SET.questions
    .slice(0, stages)
    .flatMap(({ answer }): GameAction[] => [
      { type: "stage-fired", guess: answer },
      { type: "next-stage" },
    ]);
  return serializeRun(
    actions.reduce(gameReducer, initialGameState({ ...LOADED_SET, id })),
  );
};
const rows = () =>
  screen.getAllByRole("listitem").map((row) => row.textContent ?? "");

describe("Archive", () => {
  it("lists every launch before today, newest first, with how each went", () => {
    vi.setSystemTime(noonOfLaunch(5));
    localStorage.setItem(
      HISTORY_STORAGE_KEY,
      JSON.stringify({ "004": { points: 1234, grid: "🟢🟢🟡🟠🔴" } }),
    );
    localStorage.setItem(archiveRunKey("003"), runAfter("003", 5));
    localStorage.setItem(archiveRunKey("002"), runAfter("002", 2));
    render(<Archive today={5} />);
    const [fourth, third, second, first, ...more] = rows();
    expect(more).toEqual([]);
    expect(fourth).toMatch(/^#004.*🟢🟢🟡🟠🔴 1,234Flown on the day$/);
    expect(third).toMatch(/^#003.*🎯🎯🎯🎯🎯 6,250Replayed$/);
    expect(second).toMatch(/^#002.*🎯🎯 2,500In progress$/);
    expect(first).toMatch(/^#001.*Not flown yet$/);
    expect(
      screen
        .getAllByRole("link", { name: /^#/ })
        .map((link) => link.getAttribute("href")),
    ).toEqual(["/?launch=4", "/?launch=3", "/?launch=2", "/?launch=1"]);
  });
  it("shows the day's own result over a later replay", () => {
    localStorage.setItem(
      HISTORY_STORAGE_KEY,
      JSON.stringify({ "001": { points: 10, grid: "🔴" } }),
    );
    localStorage.setItem(archiveRunKey("001"), runAfter("001", 5));
    render(<Archive today={2} />);
    expect(rows()[0]).toMatch(/🔴 10Flown on the day$/);
  });
  it("is still a list when what is saved is damaged", () => {
    localStorage.setItem(HISTORY_STORAGE_KEY, "{");
    localStorage.setItem(archiveRunKey("001"), '{"version":2}');
    render(<Archive today={2} />);
    expect(rows()[0]).toMatch(/Not flown yet$/);
  });
  it("says when it will open on the first day", () => {
    render(<Archive today={1} />);
    expect(screen.getByText(/opens tomorrow/)).toBeTruthy();
    expect(screen.queryAllByRole("listitem")).toEqual([]);
  });
});
