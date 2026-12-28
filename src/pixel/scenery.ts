import { STOPS } from "../game/journey";
import { arcPointAt } from "./arc";
import { ROCKET_WIDTH } from "./rocket";
import { cloud, CLOUD_LOOKS, PLANET_LOOKS } from "./sprites";

/** What stands along the route and never moves: the planets beside their stops, and the bank of cloud. */

/** Planets are drawn this many art pixels to each of their own, and stand this far off the route on the outside of its bend. */
export const PLANET_PIXEL = 2;
const PLANET_GAP = 52;
/** The bank of cloud the rocket climbs through, and how many art pixels each cloud pixel is. */
const CLOUD_SEA_ALTITUDE = 600;
export const CLOUD_PIXEL = 4;

export const CLOUD_GRIDS = CLOUD_LOOKS.map(cloud);

/** Each planet beside its stop on the route, on the outside of the bend, close enough for the rocket to feel it. */
export const PLANETS = STOPS.slice(2).map((stop, offset) => {
  const stopIndex = offset + 2;
  const look = PLANET_LOOKS[stop.name];
  const radius = look.radius * PLANET_PIXEL;
  const point = arcPointAt(stopIndex);
  // A ringed planet stands further off, so its rings pass behind the route rather than across it.
  const reach =
    ROCKET_WIDTH / 2 + PLANET_GAP + radius * (look.isRinged ? 1.5 : 1);
  return {
    stopIndex,
    look,
    radius,
    // Once the route runs nearly level it passes under the planets, so their names go on top.
    isNamedAbove: point.heading > Math.PI / 3,
    x: point.x - Math.cos(point.heading) * reach,
    altitude: point.altitude + Math.sin(point.heading) * reach,
  };
});

export const ATMOSPHERE = arcPointAt(1);

/** The bank of cloud across the sky, scattered by fixed offsets so it never looks tiled; a third of it passes in front of the rocket. */
export const CLOUD_BANK = Array.from({ length: 90 }, (_, index) => ({
  look: (index * 7) % 3,
  x: -6000 + index * 136 + ((index * 37) % 23) * 2 - 22,
  altitude: CLOUD_SEA_ALTITUDE + ((index * 53) % 41) * 2 - 40,
  isInFront: index % 3 === 0,
}));
