import { describe, expect, it } from "vitest";
import { arcPointAt } from "./arc";
import {
  beatsOf,
  type Burn,
  rocketOnFrame,
  smokeBankAt,
  travelPosition,
} from "./burn";

const burn = (changes: Partial<Burn> = {}): Burn => ({
  stageIndex: 0,
  from: 0,
  to: 1.4,
  isScrub: false,
  onFinished: () => {},
  ...changes,
});
const frameAt = (running: Burn, elapsed: number, stagesBefore = 5) =>
  rocketOnFrame(running.from, stagesBefore, {
    burn: running,
    stagesBefore,
    elapsed,
  });
/** Every moment of a burn, a frame apart. */
const momentsOf = (running: Burn) =>
  Array.from({ length: Math.ceil(beatsOf(running).endMs / 16) }, (_, frame) =>
    frameAt(running, frame * 16),
  );

describe("a hit's burn", () => {
  it.each([
    ["off the pad", burn()],
    ["in flight", burn({ stageIndex: 2, from: 2.2, to: 3.9 })],
    ["that earned next to nothing", burn({ from: 1, to: 1.001 })],
  ])(
    "%s carries the rocket from where it was to where it rests, never back",
    (_, running) => {
      const beats = beatsOf(running);
      const moments = momentsOf(running);
      expect(moments[0].footPosition).toBe(running.from);
      // The stage drops from under the rocket, so its foot is a stage further on.
      expect(frameAt(running, beats.endMs).footPosition).toBeCloseTo(
        running.to,
      );
      expect(frameAt(running, beats.endMs).followedPosition).toBeCloseTo(
        running.to,
      );
      moments.slice(1).forEach((moment, index) => {
        expect(moment.footPosition).toBeGreaterThanOrEqual(
          moments[index].footPosition - 1e-9,
        );
        // The camera glides: no more than a fraction of a stop in one frame.
        expect(
          Math.abs(moment.followedPosition - moments[index].followedPosition),
        ).toBeLessThan(0.05);
      });
    },
  );
  it("sheds one stage, with the result once it has gone", () => {
    const running = burn();
    const { separationMs, resultMs, endMs } = beatsOf(running);
    expect(frameAt(running, separationMs - 1).stagesOnRocket).toBe(5);
    expect(frameAt(running, separationMs).stagesOnRocket).toBe(4);
    expect(resultMs).toBeGreaterThan(separationMs);
    expect(endMs).toBeGreaterThan(resultMs);
    expect(frameAt(running, separationMs - 1).debris).toBeNull();
    expect(frameAt(running, separationMs + 100).debris).toMatchObject({
      isScorched: false,
    });
  });
  it("takes longer the further it goes, up to a limit", () => {
    const travel = (to: number) => beatsOf(burn({ from: 1, to })).travelMs;
    expect(travel(2)).toBeGreaterThan(travel(1.5));
    expect(travel(7)).toBe(travel(6));
  });
  it("shakes, flashes and smokes only off the pad", () => {
    expect(frameAt(burn(), 50)).toMatchObject({
      shake: expect.closeTo(1, 1),
      flashOpacity: expect.closeTo(0.7, 1),
    });
    expect(frameAt(burn(), 1500).smoke.length).toBeGreaterThan(50);
    const inFlight = frameAt(burn({ from: 2, to: 3 }), 50);
    expect(inFlight).toMatchObject({ shake: 0, flashOpacity: 0, smoke: [] });
  });
});

describe("a scrub", () => {
  it.each([0, 2.3])(
    "from %d leaves the rocket where it was, a scorched stage lighter",
    (from) => {
      const running = burn({ from, to: from + 0.1, isScrub: true });
      const { separationMs, endMs } = beatsOf(running);
      const rest = arcPointAt(from);
      expect(frameAt(running, separationMs + 50).debris).toMatchObject({
        isScorched: true,
      });
      const last = frameAt(running, endMs);
      expect(last.stagesOnRocket).toBe(4);
      expect(last.foot.x).toBeCloseTo(rest.x);
      expect(last.foot.altitude).toBeCloseTo(rest.altitude);
      expect(
        momentsOf(running).every((moment) => moment.footPosition === from),
      ).toBe(true);
      // It does lurch on the way.
      expect(
        Math.max(...momentsOf(running).map((moment) => moment.foot.altitude)),
      ).toBeGreaterThan(rest.altitude + 5);
    },
  );
});

describe("between burns", () => {
  it("the rocket stands on the pad with its engine out, or idles in flight", () => {
    expect(rocketOnFrame(0, 5, null)).toMatchObject({
      hasLeftPad: false,
      flame: "none",
      stagesOnRocket: 5,
      flightShare: 0,
      debris: null,
      smoke: [],
    });
    expect(rocketOnFrame(3.2, 2, null)).toMatchObject({
      hasLeftPad: true,
      flame: "idle",
      footPosition: 3.2,
      flightShare: 1,
    });
  });
});

describe("liftoff's smoke", () => {
  it("is all gone by the end of the burn, however short the flight", () => {
    const { endMs } = beatsOf(burn({ to: 0.01 }));
    const left = smokeBankAt(endMs).reduce(
      (thickest, puff) => Math.max(thickest, puff.opacity),
      0,
    );
    expect(left).toBeLessThan(0.02);
  });
  it("is the same every time, so a frame can be drawn again", () => {
    expect(smokeBankAt(1234)).toEqual(smokeBankAt(1234));
  });
});

describe("travelPosition", () => {
  it("holds at the pad while the engine lights", () => {
    const running = burn();
    const beats = beatsOf(running);
    expect(travelPosition(running, beats, beats.ignitionMs)).toBe(0);
    expect(
      travelPosition(running, beats, beats.ignitionMs + 200),
    ).toBeGreaterThan(0);
  });
});
