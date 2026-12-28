import {
  ROCKET_WIDTH,
  rocketHeight,
  rocketRects,
  SPENT_STAGE_HEIGHT,
  spentStageRects,
} from "./rocket";
import { CLOUD_GRIDS, PLANET_PIXEL, PLANETS } from "./scenery";
import {
  CLOUD_PALETTE,
  gridRects,
  type Palette,
  planet,
  type Rect,
  SMOKE_PALETTE,
  smokePuff,
  SOOT_PALETTE,
  type SpriteGrid,
} from "./sprites";

/**
 * The scene's art, painted once onto canvases and kept. Drawn as rects, the
 * rocket, the planets and the cloud bank would be thousands of shapes for
 * the browser to sort through on every frame of a burn; as images they are
 * one each.
 */

/** Rects painted onto a canvas of their own, whose top row is at y = top. */
function rectsCanvas(
  rects: readonly Rect[],
  width: number,
  height: number,
  top: number,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  // A phone short of memory can refuse a canvas; the game plays on without the picture.
  if (!context) return canvas;
  for (const rect of rects) {
    context.fillStyle = rect.fill;
    context.fillRect(rect.x, rect.y - top, rect.w, rect.h);
  }
  return canvas;
}

function spriteCanvas(grid: SpriteGrid, palette: Palette): HTMLCanvasElement {
  return rectsCanvas(gridRects(grid, palette), grid[0].length, grid.length, 0);
}

/** What paint makes for key: painted the first time it is asked for, and kept. */
function paintedOnce<T>(cache: Map<string, T>, key: string, paint: () => T): T {
  let painted = cache.get(key);
  if (painted === undefined) {
    painted = paint();
    cache.set(key, painted);
  }
  return painted;
}

const rocketImages = new Map<string, string>();

/** The rocket with this many stages left, as an image standing on y = 0. */
export function rocketImage(stagesLeft: number): string {
  return paintedOnce(rocketImages, `rocket ${stagesLeft}`, () => {
    const height = rocketHeight(stagesLeft);
    return rectsCanvas(
      rocketRects(stagesLeft),
      ROCKET_WIDTH,
      height,
      -height,
    ).toDataURL();
  });
}

/** A spent stage, as an image standing on y = 0: scorched when a scrub burned it. */
export function spentStageImage(isScorched: boolean): string {
  return paintedOnce(rocketImages, `spent ${isScorched}`, () =>
    rectsCanvas(
      spentStageRects(isScorched),
      ROCKET_WIDTH,
      SPENT_STAGE_HEIGHT,
      -SPENT_STAGE_HEIGHT,
    ).toDataURL(),
  );
}

const smokePuffCanvases = new Map<string, HTMLCanvasElement>();

/** A puff of smoke this many canvas pixels in radius, pale or sooty. */
export function smokePuffCanvas(
  radius: number,
  isSoot: boolean,
): HTMLCanvasElement {
  return paintedOnce(smokePuffCanvases, `${radius} ${isSoot}`, () =>
    spriteCanvas(smokePuff(radius), isSoot ? SOOT_PALETTE : SMOKE_PALETTE),
  );
}

let planetImages: { href: string; width: number; height: number }[] | null =
  null;

/** The planets as images in art pixels, painted the first time they are needed: big as they are, that takes a moment, so it waits until a launch might fly. */
export function paintedPlanets() {
  planetImages ??= PLANETS.map((shown) => {
    const art = planet(shown.look);
    return {
      href: spriteCanvas(art.grid, art.palette).toDataURL(),
      width: art.grid[0].length * PLANET_PIXEL,
      height: art.grid.length * PLANET_PIXEL,
    };
  });
  return planetImages;
}

let cloudImages: string[] | null = null;

/** The cloud bank's three looks as images, painted the first time they are needed. */
export function paintedClouds() {
  cloudImages ??= CLOUD_GRIDS.map((grid) =>
    spriteCanvas(grid, CLOUD_PALETTE).toDataURL(),
  );
  return cloudImages;
}
