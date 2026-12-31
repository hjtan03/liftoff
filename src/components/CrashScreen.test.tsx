// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setUpPage } from "../testing/page";
import { CrashScreen } from "./CrashScreen";

setUpPage();

const reportError = vi.hoisted(() => vi.fn());
vi.mock("../errorReporting", () => ({ reportError }));

const reload = vi.fn();
const problem = new Error("cannot draw");
function Broken(): never {
  throw problem;
}
const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  reload.mockClear();
  reportError.mockClear();
  vi.stubGlobal("location", { reload });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("CrashScreen", () => {
  it("stays out of the way while nothing breaks", () => {
    render(
      <CrashScreen>
        <p>the game</p>
      </CrashScreen>,
    );
    expect(screen.getByText("the game")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("replaces a game that can't be drawn, and reports why", () => {
    render(
      <CrashScreen>
        <Broken />
      </CrashScreen>,
    );
    expect(screen.getByRole("alert").textContent).toContain(
      "Houston, we have a problem.",
    );
    expect(reportError).toHaveBeenCalledTimes(1);
    expect(reportError).toHaveBeenCalledWith(problem);
  });

  it("reloads with everything kept, or starts over with only runs forgotten", () => {
    const kept = {
      "liftoff.2027.history": "{}",
      "liftoff.sound": "off",
      "liftoff.playerId": "an id",
      "someone.elses": "x",
    };
    const runs = {
      "liftoff.2027.run": "{}",
      "liftoff.2027.archive.001": "{}",
      "liftoff.2027.archive.002": "{}",
    };
    for (const [key, value] of Object.entries({ ...runs, ...kept }))
      localStorage.setItem(key, value);
    render(
      <CrashScreen>
        <Broken />
      </CrashScreen>,
    );
    click("Reload");
    expect(reload).toHaveBeenCalledTimes(1);
    expect(localStorage.length).toBe(7);

    click("Start the run over");
    expect(reload).toHaveBeenCalledTimes(2);
    expect(Object.fromEntries(Object.entries(localStorage))).toEqual(kept);
  });

  it("still reloads where storage is blocked", () => {
    vi.stubGlobal("localStorage", undefined);
    render(
      <CrashScreen>
        <Broken />
      </CrashScreen>,
    );
    click("Start the run over");
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
