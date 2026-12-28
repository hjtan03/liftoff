import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  easeInOutCubic,
  easeOutCubic,
  prefersReducedMotion,
  tween,
} from "./animation";

describe("tween", () => {
  let frames: Map<number, (time: number) => void>;
  let now: number;
  /** Shows one frame, ms after the last. */
  const showFrame = (ms: number) => {
    now += ms;
    const waiting = [...frames.values()];
    frames.clear();
    for (const frame of waiting) frame(now);
  };
  beforeEach(() => {
    frames = new Map();
    now = 5000;
    let handle = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    vi.stubGlobal("requestAnimationFrame", (frame: (time: number) => void) => {
      frames.set(++handle, frame);
      return handle;
    });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("goes from the first frame to exactly 1, then finishes once", () => {
    const seen: number[] = [];
    const onDone = vi.fn();
    tween(100, (progress) => seen.push(progress), onDone);
    for (let frame = 0; frame < 10; frame += 1) showFrame(30);
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
    expect(seen.at(-1)).toBe(1);
    expect(Math.min(...seen)).toBeGreaterThanOrEqual(0);
    expect(onDone).toHaveBeenCalledTimes(1);
  });
  it("jumps to the end when it lasts no time, as with motion reduced", () => {
    const onFrame = vi.fn();
    const onDone = vi.fn();
    tween(0, onFrame, onDone);
    showFrame(0);
    expect(onFrame).toHaveBeenLastCalledWith(1);
    expect(onDone).toHaveBeenCalledTimes(1);
  });
  it("stops where it is when cancelled", () => {
    const onFrame = vi.fn();
    const onDone = vi.fn();
    const cancel = tween(100, onFrame, onDone);
    showFrame(30);
    cancel();
    const calls = onFrame.mock.calls.length;
    showFrame(500);
    expect(onFrame).toHaveBeenCalledTimes(calls);
    expect(onDone).not.toHaveBeenCalled();
  });
});

describe("the easings", () => {
  it.each([
    ["easeOutCubic", easeOutCubic],
    ["easeInOutCubic", easeInOutCubic],
  ])("%s runs from 0 to 1 without turning back", (_, ease) => {
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
    for (let step = 1; step <= 100; step += 1)
      expect(ease(step / 100)).toBeGreaterThanOrEqual(ease((step - 1) / 100));
  });
});

describe("prefersReducedMotion", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it.each([true, false])("follows the device: %s", (matches) => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)" && matches,
    }));
    expect(prefersReducedMotion()).toBe(matches);
  });
});
