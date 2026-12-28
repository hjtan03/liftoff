import { describe, expect, it } from "vitest";
import { rocketHeight, rocketRects, ROCKET_WIDTH } from "./rocket";
import { paintSky, starChanceAt } from "./sky";
import * as sprites from "./sprites";

const isGrid = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every((row) => typeof row === "string");

describe("the sprites", () => {
  it("have rows all of one width, so nothing is drawn sheared", () => {
    const grids = Object.entries(sprites).flatMap(([name, value]) =>
      isGrid(value)
        ? [[name, value] as const]
        : Array.isArray(value) && value.every(isGrid)
          ? value.map((grid, frame) => [`${name} ${frame}`, grid] as const)
          : [],
    );
    expect(grids.length).toBeGreaterThan(5);
    for (const [name, grid] of grids)
      expect(new Set(grid.map((row) => row.length)).size, name).toBe(1);
  });
  it("draw smoke at any size a burn asks for", () => {
    for (let radius = 1; radius <= 40; radius += 1) {
      const puff = sprites.smokePuff(radius);
      expect(new Set(puff.map((row) => row.length)).size).toBe(1);
      expect(
        sprites.gridRects(puff, sprites.SMOKE_PALETTE).length,
      ).toBeGreaterThan(0);
    }
  });
});

describe("the rocket", () => {
  it("is a stage shorter for every stage it has burned, and never wider than its image", () => {
    for (let stages = 1; stages <= 5; stages += 1) {
      expect(rocketHeight(stages)).toBeGreaterThan(rocketHeight(stages - 1));
      for (const rect of rocketRects(stages)) {
        expect(rect.x).toBeGreaterThanOrEqual(0);
        expect(rect.x + rect.w).toBeLessThanOrEqual(ROCKET_WIDTH);
        expect(rect.y).toBeGreaterThanOrEqual(-rocketHeight(stages));
        expect(rect.y + rect.h).toBeLessThanOrEqual(0);
      }
    }
  });
});

describe("the sky", () => {
  const paint = (topAltitude: number) => {
    const image = {
      width: 60,
      height: 40,
      data: new Uint8ClampedArray(60 * 40 * 4),
    } as ImageData;
    paintSky(image, {
      topAltitude,
      altitudePerRow: 1,
      leftColumn: -30,
      pixelSize: 2,
      starShiftX: 0,
      starShiftY: 0,
    });
    return image.data;
  };
  it("covers every pixel, from under the horizon to deep space", () => {
    for (const altitude of [-200, 0, 500, 5000, 50_000])
      expect(
        paint(altitude).every(
          (value, index) => index % 4 !== 3 || value === 255,
        ),
      ).toBe(true);
  });
  it("gets darker on the way up", () => {
    const light = (altitude: number) =>
      paint(altitude).reduce((sum, value) => sum + value, 0);
    expect(light(5000)).toBeLessThan(light(500));
    expect(light(500)).toBeLessThan(light(20));
  });
  it("has no stars at the horizon and more the higher it goes", () => {
    expect(starChanceAt(0)).toBe(0);
    expect(starChanceAt(1000)).toBeGreaterThan(starChanceAt(200));
    expect(starChanceAt(1e9)).toBeLessThan(1);
  });
});
