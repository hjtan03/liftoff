import { stopIndexAt } from "../game/journey";
import { type ArcPoint, arcPointsBetween } from "./arc";
import { isAtPad } from "./burn";
import { PAD_HEIGHT, PAD_WIDTH, ROCKET_FOOT } from "./padLayout";
import { PLANETS } from "./scenery";

/**
 * Where the camera stands: framing the rocket on the pad, riding with it in
 * flight, and pulled back over the whole route once the launch is over.
 */

/** On the pad the camera holds still while the rocket climbs out of the smoke, until its nose comes within this many screen pixels of the top of the window, where the heads-up bar is. */
const TOP_MARGIN = 80;
/** In flight the camera keeps the rocket's foot this share of the sky above where it stood on the pad, with the rocket's middle across from the centre. */
const FLIGHT_LIFT_SHARE = 0.07;
const FOLLOW_AHEAD = 80;

/** The window as measured, and the sizes the stylesheet sets for it. */
export type View = {
  width: number;
  height: number;
  artPixelSize: number;
  groundHeight: number;
  /** What the flight report covers once the camera pulls back, so the route is framed in the rest. */
  overviewInsets: { top: number; right: number; bottom: number; left: number };
};

/** What the camera looks at: the world point it holds at a screen anchor, and how far it has pulled back. */
type Camera = {
  x: number;
  altitude: number;
  zoom: number;
  anchorX: number;
  anchorY: number;
};

/** How many screen pixels make an art pixel in flight: one fewer than on the pad, so the camera pulls back by a whole step and stays crisp. */
export const flightPixelSize = (view: View) =>
  Math.max(1, view.artPixelSize - 1);

/**
 * Where the camera stands to follow a rocket standingHeight art pixels tall,
 * flightShare of the way from framing the pad to framing the flight,
 * holding the rocket's middle across from the centre either way. On the
 * pad the rocket stands at full size and the camera holds still until its
 * nose nears the top of the window; in flight the camera has pulled back a
 * step and follows it closely.
 */
export function followCamera(
  view: View,
  foot: ArcPoint,
  standingHeight: number,
  flightShare: number,
): Camera {
  const padFootY = padFootScreenY(view);
  const zoom =
    1 + (flightPixelSize(view) / view.artPixelSize - 1) * flightShare;
  const flightLiftArt =
    (padFootY / (view.artPixelSize * zoom)) * FLIGHT_LIFT_SHARE;
  const pixelsPerArtPixel = view.artPixelSize * zoom;
  const holdArt = Math.max(
    flightLiftArt,
    (padFootY - TOP_MARGIN) / pixelsPerArtPixel - standingHeight,
  );
  const liftArt = holdArt + (flightLiftArt - holdArt) * flightShare;
  return {
    x: foot.x + Math.sin(foot.heading) * FOLLOW_AHEAD,
    altitude: Math.max(0, foot.altitude - liftArt),
    zoom,
    anchorX: view.width / 2,
    anchorY: padFootY,
  };
}

/** The camera pulled back to frame the whole flight: the pad, the route flown, and the planets passed, in the part of the window the report leaves free. */
export function overviewCamera(view: View, endPosition: number): Camera {
  // The pad, from a strip of soil under it to the top of its tower.
  const box = {
    left: -PAD_WIDTH / 2,
    right: PAD_WIDTH / 2,
    bottom: -40,
    top: 200,
  };
  const include = (x: number, altitude: number, margin: number) => {
    box.left = Math.min(box.left, x - margin);
    box.right = Math.max(box.right, x + margin);
    box.bottom = Math.min(box.bottom, altitude - margin);
    box.top = Math.max(box.top, altitude + margin);
  };
  for (const point of arcPointsBetween(0, endPosition, 24))
    include(point.x, point.altitude, 140);
  for (const passed of PLANETS)
    if (passed.stopIndex <= stopIndexAt(endPosition))
      include(passed.x, passed.altitude, passed.radius + 16);
  const insets = view.overviewInsets;
  const across = spanBetween(view.width, insets.left, insets.right);
  const down = spanBetween(view.height, insets.top, insets.bottom);
  const fit = Math.min(
    across.length / (box.right - box.left),
    down.length / (box.top - box.bottom),
  );
  return {
    x: (box.left + box.right) / 2,
    altitude: (box.bottom + box.top) / 2,
    // Pulling back never pulls in closer than the camera already is.
    zoom: Math.min(
      isAtPad(endPosition) ? 1 : flightPixelSize(view) / view.artPixelSize,
      fit / view.artPixelSize,
    ),
    anchorX: across.start + across.length / 2,
    anchorY: down.start + down.length / 2,
  };
}

/** The span of the window the panels leave free along one side; a window too small for that gives the route its middle third and lets the panels cover what they cover. */
function spanBetween(
  size: number,
  coveredBefore: number,
  coveredAfter: number,
): { start: number; length: number } {
  const free = size - coveredBefore - coveredAfter;
  return free >= size / 3
    ? { start: coveredBefore, length: free }
    : { start: size / 3, length: size / 3 };
}

/**
 * The camera part of the way from one framing to another. The zoom eases
 * out evenly on a log scale, and the camera slides across only as fast as
 * the view widens, so what it started on never leaves the frame.
 */
export function cameraBetween(from: Camera, to: Camera, share: number): Camera {
  const zoom = from.zoom * (to.zoom / from.zoom) ** share;
  const slide =
    from.zoom === to.zoom
      ? share
      : (1 / zoom - 1 / from.zoom) / (1 / to.zoom - 1 / from.zoom);
  const along = (start: number, end: number) => start + (end - start) * slide;
  return {
    x: along(from.x, to.x),
    altitude: along(from.altitude, to.altitude),
    zoom,
    anchorX: along(from.anchorX, to.anchorX),
    anchorY: along(from.anchorY, to.anchorY),
  };
}

/** How far down the window the rocket's foot stands on the pad: the pad sits on the soil band, which holds the controls. */
export function padFootScreenY(view: View): number {
  return (
    view.height -
    view.groundHeight -
    (PAD_HEIGHT - ROCKET_FOOT.y) * view.artPixelSize
  );
}
