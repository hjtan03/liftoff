// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { HISTORY_STORAGE_KEY, RUN_STORAGE_KEY } from "./game/progress";
import {
  EXACT_ANSWERS,
  noonOfLaunch,
  PUBLISHED_SET,
  setUpPage,
} from "./testing/page";

setUpPage();

/** What the network does with a request for a question set; anything to the API fails, as with the server down. */
let serveSet: (url: string) => Promise<Response>;
const requests: { url: string; body: unknown }[] = [];
const requestsTo = (part: string) =>
  requests.filter(({ url }) => url.includes(part));

beforeEach(() => {
  requests.length = 0;
  serveSet = async () => Response.json(PUBLISHED_SET);
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    requests.push({ url, body: init?.body && JSON.parse(String(init.body)) });
    if (url.startsWith("/questions/")) return serveSet(url);
    throw new TypeError("Load failed");
  });
});

/** Opens the page and lets this long go by. */
const open = async (search = "", ms = 0) => {
  history.replaceState(null, "", `/${search}`);
  const page = render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  await pass(ms);
  return page;
};
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const click = (name: string | RegExp) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
const answer = (value: string) =>
  fireEvent.change(screen.getByLabelText("Your answer"), { target: { value } });

describe("opening the page", () => {
  it("says it is loading, then asks the first question", async () => {
    let arrive: (response: Response) => void = () => {};
    serveSet = () => new Promise((resolve) => (arrive = resolve));
    await open();
    expect(screen.getByText("Loading the day’s questions…")).toBeTruthy();
    await act(async () => arrive(Response.json(PUBLISHED_SET)));
    expect(screen.getByText(PUBLISHED_SET.questions[0].prompt)).toBeTruthy();
    expect(requests[0].url).toBe("/questions/001.json");
  });

  it("tries again by itself, with no word to the player, when the network drops", async () => {
    let failures = 2;
    serveSet = async () => {
      if (failures-- > 0) throw new TypeError("Load failed");
      return Response.json(PUBLISHED_SET);
    };
    // One mount, so the failures aren't shared with StrictMode's second.
    render(<App />);
    await pass(100);
    expect(screen.queryByRole("alert")).toBeNull();
    await pass(3000);
    expect(screen.getByLabelText("Your answer")).toBeTruthy();
    expect(requestsTo("/api/error")).toEqual([]);
  });

  it("offers another try when the network stays down, reports it, and recovers", async () => {
    serveSet = async () => {
      throw new TypeError("Load failed");
    };
    await open("", 3000);
    expect(screen.getByRole("alert").textContent).toContain("Lost the signal.");
    expect(document.body.textContent).not.toContain("Load failed");
    expect(requestsTo("/api/error")).toHaveLength(1);

    serveSet = async () => Response.json(PUBLISHED_SET);
    await click("Try again");
    expect(screen.getByLabelText("Your answer")).toBeTruthy();
  });

  it("points to the archive when the day has no set, without retrying or reporting", async () => {
    serveSet = async () => new Response("", { status: 404 });
    render(<App />);
    await pass(5000);
    expect(screen.getByText("No launch today.")).toBeTruthy();
    expect(requestsTo("/questions/")).toHaveLength(1);
    expect(requestsTo("/api/error")).toEqual([]);
  });

  it.each([
    ["?archive", "Past launches"],
    ["?launch=9", "Still on the pad."],
  ])("%s asks for no questions", async (search, heading) => {
    await open(search);
    expect(screen.getByText(heading)).toBeTruthy();
    expect(requestsTo("/questions/")).toEqual([]);
  });

  it("says a launch that never was never was", async () => {
    vi.setSystemTime(noonOfLaunch(3));
    serveSet = async () => new Response("", { status: 404 });
    await open("?launch=2");
    expect(screen.getByText("No such launch.")).toBeTruthy();
  });

  it("counts down before the first launch", async () => {
    vi.setSystemTime(noonOfLaunch(-1));
    await open();
    expect(screen.getByText("T−2 days")).toBeTruthy();
    expect(document.querySelector(".note")?.textContent).toContain(
      "lifts off at midnight Eastern on Friday, January 1. Five questions",
    );
  });
});

describe("a launch with the server down", () => {
  const flyStage = async (stage: number, guess: string) => {
    answer(guess);
    await click(`Fire stage ${stage}`);
  };

  it("plays through, saves the finish, and shows it again after a refresh", async () => {
    const page = await open();
    for (const [index, exact] of EXACT_ANSWERS.entries()) {
      await flyStage(index + 1, exact);
      expect(screen.getByText("Docked.")).toBeTruthy();
      await click(index === 4 ? "Flight report" : "Next stage");
    }
    expect(screen.getByText("Reached Neptune")).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(HISTORY_STORAGE_KEY)!)).toEqual({
      "001": { points: 6250, grid: "🎯🎯🎯🎯🎯" },
    });
    expect(requestsTo("/api/guess").map(({ body }) => body)).toEqual(
      EXACT_ANSWERS.map((guess, index) => ({
        launch: 1,
        stage: index + 1,
        guess: Number(guess),
        hints: [],
      })),
    );

    page.unmount();
    await open();
    expect(screen.getByText("Reached Neptune")).toBeTruthy();
    expect(requestsTo("/api/guess")).toHaveLength(5);
  });

  it("comes back to a question half answered, and to a result just revealed", async () => {
    let page = await open();
    answer("12");
    page.unmount();
    page = await open();
    expect(screen.getByLabelText<HTMLInputElement>("Your answer").value).toBe(
      "12",
    );
    await flyStage(1, "140");
    page.unmount();
    await open();
    expect(screen.getByText("In orbit.")).toBeTruthy();
    await click("Next stage");
    expect(screen.getByText(PUBLISHED_SET.questions[1].prompt)).toBeTruthy();
  });

  it("charges for a hint once, through a refresh, to the grid in the history", async () => {
    const page = await open();
    await click("Hint");
    expect(document.activeElement?.id).toBe("hints");
    await click(/^Method/);
    const setup = PUBLISHED_SET.questions[0].hints!.setup;
    expect(document.activeElement?.textContent).toContain(setup);
    // Taken, so it stays up with the panel closed and after a refresh.
    await click("Hint");
    expect(screen.queryByRole("button", { name: /^Numbers/ })).toBeNull();
    page.unmount();
    await open();
    expect(screen.getByText(setup)).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("500");

    for (const [index, exact] of EXACT_ANSWERS.entries()) {
      await flyStage(index + 1, exact);
      await click(index === 4 ? "Flight report" : "Next stage");
      expect(screen.queryByText(setup)).toBeNull();
    }
    expect(requestsTo("/api/guess")[0].body).toMatchObject({
      hints: ["setup"],
    });
    expect(JSON.parse(localStorage.getItem(HISTORY_STORAGE_KEY)!)).toEqual({
      "001": { points: 5500, grid: "🎯💡🎯🎯🎯🎯" },
    });
  });

  it("offers only the hints a question has, and closes them with Escape", async () => {
    await open();
    await click("Hint");
    const { hints } = PUBLISHED_SET.questions[0];
    expect(Object.keys(hints!).sort()).toEqual(["numbers", "setup", "term"]);
    const panel = screen.getByRole("region", { name: "Hints" });
    expect(panel.querySelectorAll("button")).toHaveLength(3);
    fireEvent.keyDown(panel, { key: "Escape" });
    expect(screen.queryByRole("region", { name: "Hints" })).toBeNull();
    expect(document.activeElement?.id).toBe("hint-button");
    await flyStage(1, "184");
    await click("Next stage");
    await click("Hint");
    expect(
      screen.getByRole("region", { name: "Hints" }).querySelectorAll("button"),
    ).toHaveLength(Object.keys(PUBLISHED_SET.questions[1].hints!).length);
  });

  it("takes an answer from the calculator", async () => {
    await open();
    await click("Calculator");
    for (const key of ["4", "2", "×", "1", "2"]) await click(key);
    await click("Use as answer");
    expect(screen.getByLabelText<HTMLInputElement>("Your answer").value).toBe(
      "504",
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("flies again from the first question, with the first result kept", async () => {
    await open();
    for (let stage = 1; stage <= 5; stage += 1) {
      await flyStage(stage, "400");
      await click(/Next stage|Flight report/);
    }
    // The report comes up on the next animation frame, which runs in real time.
    await act(() => vi.waitFor(() => screen.getByText("Fly it again")));
    const kept = localStorage.getItem(HISTORY_STORAGE_KEY);
    await click("Fly it again");
    expect(screen.getByText(PUBLISHED_SET.questions[0].prompt)).toBeTruthy();
    expect(localStorage.getItem(HISTORY_STORAGE_KEY)).toBe(kept);
  });

  it("keeps a replay out of the history, and its guesses off the server", async () => {
    vi.setSystemTime(noonOfLaunch(3));
    await open("?launch=1");
    await flyStage(1, EXACT_ANSWERS[0]);
    expect(screen.getByText("Docked.")).toBeTruthy();
    expect(requestsTo("/api/guess")).toEqual([]);
    expect(localStorage.getItem(RUN_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem("liftoff.2027.archive.001")).toContain(
      "docked",
    );
  });

  it("takes nothing from a launch 1 finished under the old numbering", async () => {
    let page = await open();
    for (let stage = 1; stage <= 5; stage += 1) {
      await flyStage(stage, "400");
      await click(/Next stage|Flight report/);
    }
    const oldRun = localStorage.getItem(RUN_STORAGE_KEY)!;
    expect(oldRun).toContain('"phase":"done"');
    page.unmount();
    localStorage.clear();
    localStorage.setItem("liftoff.run", oldRun);
    localStorage.setItem("liftoff.archive.001", oldRun);
    localStorage.setItem(
      "liftoff.history",
      JSON.stringify({
        "001": { points: 10, grid: "🔴" },
        "002": { points: 10, grid: "🔴" },
      }),
    );

    page = await open();
    expect(screen.getByText(PUBLISHED_SET.questions[0].prompt)).toBeTruthy();
    for (const [index, exact] of EXACT_ANSWERS.entries()) {
      await flyStage(index + 1, exact);
      await click(index === 4 ? "Flight report" : "Next stage");
    }
    expect(JSON.parse(localStorage.getItem(HISTORY_STORAGE_KEY)!)).toEqual({
      "001": { points: 6250, grid: "🎯🎯🎯🎯🎯" },
    });
    page.unmount();
    await open();
    expect(document.querySelector(".streak")?.textContent).toMatch(
      /Streak 1.*Launches flown 1/,
    );
  });

  it("starts over from a saved run it can't read", async () => {
    localStorage.setItem(RUN_STORAGE_KEY, '{"version":2,"launchNumber":"001"}');
    await open();
    expect(screen.getByText(PUBLISHED_SET.questions[0].prompt)).toBeTruthy();
  });
});
