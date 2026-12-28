import { beforeEach, describe, expect, it, vi } from "vitest";

/** The least of Web Audio the sounds use, counting what starts. */
class FakeAudioContext {
  static latest: FakeAudioContext;
  state = "running";
  currentTime = 0;
  sampleRate = 100;
  destination = {};
  started = 0;
  resume = vi.fn(async () => void (this.state = "running"));
  suspend = vi.fn(async () => void (this.state = "suspended"));
  constructor() {
    FakeAudioContext.latest = this;
  }
  private param() {
    return {
      value: 0,
      setValueAtTime() {},
      exponentialRampToValueAtTime(value: number) {
        // The real one throws on zero, which would cut a launch short.
        if (!(value > 0)) throw new RangeError("must be above zero");
      },
    };
  }
  private node() {
    return {
      connect: (next: unknown) => next,
      start: () => void (this.started += 1),
      stop() {},
      gain: this.param(),
      frequency: this.param(),
    };
  }
  createGain = () => this.node();
  createOscillator = () => this.node();
  createBiquadFilter = () => this.node();
  createBufferSource = () => this.node();
  createBuffer = (_: number, length: number) => ({
    getChannelData: () => new Float32Array(length),
  });
}

let sound: typeof import("./sound");
let saved: Map<string, string>;

beforeEach(async () => {
  saved = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => void saved.set(key, value),
  });
  vi.stubGlobal("window", { AudioContext: FakeAudioContext });
  vi.resetModules();
  sound = await import("./sound");
  return () => vi.unstubAllGlobals();
});

describe("sound", () => {
  it("plays every effect", () => {
    const { sfx } = sound;
    sfx.tick();
    const context = FakeAudioContext.latest;
    const effects: [string, () => void][] = [
      ["fire", sfx.fire],
      ["separate", sfx.separate],
      ["sputter", sfx.sputter],
      ["misfire", sfx.misfire],
      ["next", sfx.next],
      ["tick", sfx.tick],
      ["liftoff", () => sfx.liftoff(4)],
      ["burn", () => sfx.burn(2)],
      ["a stop past the last note", () => sfx.passStop(99)],
      ["stageFired", () => sfx.stageFired(1)],
    ];
    for (const [name, play] of effects) {
      const before = context.started;
      play();
      expect(context.started, name).toBeGreaterThan(before);
    }
  });

  it("gives a closer guess a longer chime", () => {
    const notes = ([1, 2, 3, 4] as const).map((level) => {
      sound.sfx.tick();
      const before = FakeAudioContext.latest.started;
      sound.sfx.stageFired(level);
      return FakeAudioContext.latest.started - before;
    });
    expect(notes).toEqual([...notes].sort((a, b) => a - b));
    expect(new Set(notes).size).toBe(4);
  });

  it.each(["suspended", "interrupted"])(
    "resumes audio the browser left %s, even when it refuses",
    async (state) => {
      sound.sfx.tick();
      const context = FakeAudioContext.latest;
      context.state = state;
      context.resume.mockRejectedValueOnce(new Error("not allowed"));
      sound.sfx.tick();
      expect(context.resume).toHaveBeenCalledTimes(1);
      // An unhandled rejection here would fail the run.
      await Promise.resolve();
    },
  );

  it("makes no sound while muted, and remembers the switch", async () => {
    sound.sfx.tick();
    const context = FakeAudioContext.latest;
    sound.setMuted(true);
    const before = context.started;
    sound.sfx.fire();
    expect(context.started).toBe(before);
    expect(saved.get("liftoff.sound")).toBe("off");

    vi.resetModules();
    const reloaded = await import("./sound");
    reloaded.sfx.fire();
    expect(FakeAudioContext.latest).toBe(context);
    reloaded.setMuted(false);
    expect(saved.get("liftoff.sound")).toBe("on");
    reloaded.sfx.fire();
    expect(FakeAudioContext.latest).not.toBe(context);
  });

  it("stays quiet in a browser without Web Audio", () => {
    vi.stubGlobal("window", {});
    expect(() => sound.sfx.fire()).not.toThrow();
  });
});
