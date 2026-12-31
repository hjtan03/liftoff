import { describe, expect, it, vi } from "vitest";
import type { Crowd } from "./contract.js";
import { fetchCrowd, playerId, submitGuess, trackEvent } from "./client.js";

const CROWD: Crowd = {
  players: 3,
  unhintedPlayers: 3,
  closeShare: 0.3333,
  percentile: 0.6667,
};

function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => void values.delete(key),
    setItem: (key, value) => void values.set(key, value),
  };
}

const request: Parameters<typeof submitGuess>[0] = {
  launch: 6,
  stage: 1,
  guess: 459,
  hints: ["term"],
};

describe("playerId", () => {
  it("creates a UUID once and keeps it", () => {
    const storage = memoryStorage();
    const first = playerId(storage);
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    expect(playerId(storage)).toBe(first);
  });

  it("replaces a stored id that isn't a UUID", () => {
    const storage = memoryStorage();
    storage.setItem("liftoff.playerId", "not-a-uuid");
    const id = playerId(storage);
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(storage.getItem("liftoff.playerId")).toBe(id);
  });

  it("still returns an id when storage is unavailable", () => {
    expect(playerId(null)).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe("submitGuess", () => {
  it("posts the guess with the player id and returns the crowd", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({ hit: true, exact: true, points: 1250, crowd: CROWD }),
    );
    await expect(submitGuess(request, fetchImpl)).resolves.toEqual(CROWD);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("/api/guess");
    expect(init.keepalive).toBe(true);
    expect(JSON.parse(init.body as string)).toEqual({
      launch: 6,
      stage: 1,
      guess: 459,
      hints: ["term"],
    });
    expect(new Headers(init.headers).get("x-player-id")).toMatch(
      /^[0-9a-f-]{36}$/,
    );
  });

  it("uses the crowd from a 409 for a stage already recorded", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json(
        { error: "already-submitted", crowd: CROWD },
        { status: 409 },
      ),
    );
    await expect(submitGuess(request, fetchImpl)).resolves.toEqual(CROWD);
  });

  it("gives null when the server errors or cannot be reached", async () => {
    await expect(
      submitGuess(request, async () => new Response("", { status: 500 })),
    ).resolves.toBeNull();
    await expect(
      submitGuess(request, async () => {
        throw new TypeError("offline");
      }),
    ).resolves.toBeNull();
  });
});

describe("fetchCrowd", () => {
  it("returns each stage's crowd without a percentile", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({
        launch: 6,
        stages: [
          {
            stage: 1,
            players: 3,
            unhintedPlayers: 2,
            closeShare: 0.5,
          },
        ],
      }),
    );
    await expect(fetchCrowd(6, fetchImpl)).resolves.toEqual([
      {
        players: 3,
        unhintedPlayers: 2,
        closeShare: 0.5,
        percentile: null,
      },
    ]);
    expect(fetchImpl).toHaveBeenCalledWith("/api/crowd?launch=6");
  });

  it("gives null when the server fails", async () => {
    await expect(
      fetchCrowd(6, async () => new Response("", { status: 503 })),
    ).resolves.toBeNull();
  });
});

describe("trackEvent", () => {
  it("posts the event once per page load, without waiting or throwing", () => {
    const fetchImpl = vi.fn(async () => Response.json({ recorded: true }));
    trackEvent(4, "result_shared", fetchImpl);
    trackEvent(4, "result_shared", fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("/api/event");
    expect(init.keepalive).toBe(true);
    expect(JSON.parse(init.body as string)).toEqual({
      launch: 4,
      name: "result_shared",
    });
  });

  it("swallows a failing network", () => {
    expect(() =>
      trackEvent(5, "launch_opened", () => Promise.reject(new TypeError())),
    ).not.toThrow();
  });
});
