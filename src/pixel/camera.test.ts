import { describe, expect, it } from "vitest";
import { STOPS } from "../game/journey";
import { arcPointAt } from "./arc";
import {
  cameraBetween,
  flightPixelSize,
  followCamera,
  overviewCamera,
  padFootScreenY,
  type View,
} from "./camera";

const PHONE: View = {
  width: 390,
  height: 664,
  artPixelSize: 2,
  groundHeight: 190,
  overviewInsets: { top: 150, right: 40, bottom: 240, left: 0 },
};
const DESKTOP: View = {
  width: 1440,
  height: 900,
  artPixelSize: 3,
  groundHeight: 180,
  overviewInsets: { top: 80, right: 60, bottom: 40, left: 620 },
};
const ROCKET_HEIGHT = 200;

type Camera = ReturnType<typeof followCamera>;
/** Where a point of the world shows in the window. */
const onScreen = (
  view: View,
  camera: Camera,
  point: { x: number; altitude: number },
) => {
  const pixels = view.artPixelSize * camera.zoom;
  return {
    x: camera.anchorX + (point.x - camera.x) * pixels,
    y: camera.anchorY - (point.altitude - camera.altitude) * pixels,
  };
};

describe.each([
  ["a phone", PHONE],
  ["a desktop", DESKTOP],
])("the camera on %s", (_, view) => {
  it("keeps the rocket's foot on the pad before liftoff", () => {
    const camera = followCamera(view, arcPointAt(0), ROCKET_HEIGHT, 0);
    expect(camera.zoom).toBe(1);
    expect(onScreen(view, camera, arcPointAt(0)).y).toBeCloseTo(
      padFootScreenY(view),
    );
  });
  it("keeps the rocket in the window all the way out, on whole pixels", () => {
    for (let position = 0.5; position < STOPS.length; position += 0.25) {
      const foot = arcPointAt(position);
      const camera = followCamera(view, foot, ROCKET_HEIGHT, 1);
      const { x, y } = onScreen(view, camera, foot);
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(view.width);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(view.height);
      expect(view.artPixelSize * camera.zoom).toBe(flightPixelSize(view));
    }
  });
  it.each([0, 0.4, 2.5, STOPS.length - 1])(
    "frames the whole route flown to %d in the space the report leaves",
    (end) => {
      const camera = overviewCamera(view, end);
      for (let position = 0; position <= end; position += 0.1) {
        const { x, y } = onScreen(view, camera, arcPointAt(position));
        expect(x).toBeGreaterThanOrEqual(view.overviewInsets.left);
        expect(x).toBeLessThanOrEqual(view.width - view.overviewInsets.right);
        expect(y).toBeGreaterThanOrEqual(view.overviewInsets.top);
        expect(y).toBeLessThanOrEqual(view.height - view.overviewInsets.bottom);
      }
    },
  );
  it("pulls back from one framing to the other without overshooting", () => {
    const from = followCamera(view, arcPointAt(5), ROCKET_HEIGHT, 1);
    const to = overviewCamera(view, 5);
    const closeTo = (camera: Camera) =>
      Object.fromEntries(
        Object.entries(camera).map(([key, value]) => [
          key,
          expect.closeTo(value, 6),
        ]),
      );
    expect(cameraBetween(from, to, 0)).toEqual(closeTo(from));
    expect(cameraBetween(from, to, 1)).toEqual(closeTo(to));
    let zoom = from.zoom;
    for (let share = 0.1; share <= 1; share += 0.1) {
      const between = cameraBetween(from, to, share);
      expect(between.zoom).toBeLessThan(zoom);
      zoom = between.zoom;
    }
  });
});

describe("a window too small for the panels", () => {
  it("still gives the route a third of it", () => {
    const tiny = {
      ...PHONE,
      height: 300,
      overviewInsets: { top: 200, right: 0, bottom: 200, left: 0 },
    };
    const camera = overviewCamera(tiny, 3);
    expect(camera.zoom).toBeGreaterThan(0);
    expect(camera.anchorY).toBe(150);
  });
});
