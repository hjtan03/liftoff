import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import firstPublishedSet from "../../public/questions/001.json";
import type { QuestionSet } from "../questions/schema";
import {
  type LoadedQuestionSet,
  withComputedAnswers,
} from "../questions/source";

/** Launch 1 as published, whose exact answers are EXACT_ANSWERS. */
export const PUBLISHED_SET = firstPublishedSet as QuestionSet;
export const LOADED_SET: LoadedQuestionSet = withComputedAnswers(PUBLISHED_SET);
export const EXACT_ANSWERS = ["506", "328", "2343", "4011", "448"];

/** Noon Eastern on the day of a launch. */
export const noonOfLaunch = (launch: number) =>
  new Date(Date.UTC(2026, 9, 23 + launch, 17));

/**
 * What jsdom lacks and the game asks a browser for, set up afresh for each
 * test in the file: a player with a mouse who prefers reduced motion, so
 * burns are over at once, on the day of launch 1. Nothing is laid out, so the
 * scene never has a size to draw at; the play-through covers it.
 */
export function setUpPage() {
  beforeEach(() => {
    localStorage.clear();
    history.replaceState(null, "", "/");
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: /reduced-motion|hover/.test(query),
    }));
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
    vi.useFakeTimers({
      now: noonOfLaunch(1),
      toFake: ["Date", "setTimeout", "clearTimeout"],
    });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
}
