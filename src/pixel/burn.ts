import { easeInOutCubic } from "../animation";
import { type ArcPoint, arcPointAt, STOP_SPACING } from "./arc";
import { SPENT_STAGE_HEIGHT, STAGE_HEIGHT } from "./rocket";

/**
 * How a stage burns, as functions of the time since it lit: a hit's climb
 * along the route and the stage dropping away at the end of it, a scrub's
 * cough and lurch, and the smoke of both. Nothing here draws; the scene
 * asks where everything is on each frame.
 */

/** A hit's burn, in milliseconds: the engine lights, the rocket travels for longer the further it goes, the spent stage drops away, and the result comes up. Off the pad, the engine burns in the smoke a while before the rocket moves. */
const IGNITION_MS = 350;
const LIFTOFF_IGNITION_MS = 1400;
const TRAVEL_MS = { base: 1300, perStop: 900, longest: 3000 };
const CUTOFF_MS = 350;
const SEPARATION_TO_RESULT_MS = 450;
/** Once the stage drops, the shorter rocket's foot is a stage further on; the camera glides there over this long rather than jumping. */
const CAMERA_SETTLE_MS = 450;
const DEBRIS_LIFE_MS = 1600;
/** A scrub: the engine coughs, the rocket lurches NUDGE art pixels along its heading, the scorched stage drops at the top of the lurch, and what is left sinks back. */
const SPUTTER_MS = 1000;
const SPUTTER_SEPARATION_MS = 450;
const NUDGE = 16;

/** A spent stage falling away, in art pixels a millisecond: back along the route, off to one side, turning over, and pulled down. */
const DEBRIS = {
  fallBackSpeed: 0.06,
  driftSpeed: 0.024,
  spinDegreesPerMs: 0.15,
  gravity: 0.0001,
};

/** Liftoff's white flash and how long the camera shakes. */
const FLASH_MS = 280;
const SHAKE_MS = 1800;

/**
 * The smoke bank at liftoff: puffs roll out from the flame trench both ways
 * along the ground and pile up into a bank the rocket climbs out of, lit
 * pink near the engine, then drift apart. Its reach and height are in art
 * pixels.
 */
const SMOKE = {
  puffCount: 110,
  rollOutMs: 1500,
  reach: 600,
  height: 200,
  smallestRadius: 12,
  largestRadius: 30,
  lifeMs: 6500,
  fadeMs: 2400,
  /** How quickly each puff rolls out to its place, climbs, and swells, as the time it takes to get most of the way; and how it keeps drifting up after. */
  rollMs: 450,
  climbMs: 900,
  swellMs: 600,
  driftPerMs: 0.003,
};

/** The engine's pink light on the smoke: how far it reaches across the bank, and how high the rocket climbs before it no longer lights it, in art pixels. */
export const ENGINE_LIGHT = {
  rgb: "255, 150, 210",
  reach: 220,
  fadedByAltitude: 400,
};

/** Liftoff's camera: a beat after the rocket starts to move it pulls back to flight scale, over a fixed time so the move reads however hard the rocket accelerates. */
const LIFTOFF_ZOOM = { delayMs: 300, durationMs: 1200 };
/**
 * The climb's motion: a heavy start that accelerates over ACCELERATE_SHARE
 * of the time, covering ACCELERATE_DISTANCE of the way, then easing to a
 * stop. The distance is chosen so the two halves meet at the same speed.
 */
const ACCELERATE_SHARE = 0.65;

const ACCELERATE_DISTANCE = (2 * ACCELERATE_SHARE) / (3 - ACCELERATE_SHARE);

/** How far back the burning plume reaches from the nozzle, in art pixels. */
const PLUME_LENGTH = 300;
/** A puff of a burn's smoke starts this small and swells a pixel at a time. */
const SMALLEST_PUFF_RADIUS = 2;
const PUFF_SWELL_MS = 140;

/** Whether a route position is the pad itself, where the rocket stands until a burn carries it off. */
export const isAtPad = (position: number) => position === 0;

/** A stage burning: which one, the route positions it carries the rocket between, and whether it was scrubbed. onFinished runs once its result can come up. */
export type Burn = {
  stageIndex: number;
  from: number;
  to: number;
  isScrub: boolean;
  onFinished: () => void;
};

/** A burn under way: the burn, the stages the rocket had when it lit, and how far into it we are. */
export type Timeline = { burn: Burn; stagesBefore: number; elapsed: number };

/** When each beat of a burn falls, in milliseconds from when it lights. */
type Beats = {
  ignitionMs: number;
  travelMs: number;
  separationMs: number;
  resultMs: number;
  endMs: number;
};

export function beatsOf(burn: Burn): Beats {
  if (burn.isScrub)
    return {
      ignitionMs: 0,
      travelMs: 0,
      separationMs: SPUTTER_SEPARATION_MS,
      resultMs: SPUTTER_MS,
      endMs: SPUTTER_SEPARATION_MS + DEBRIS_LIFE_MS,
    };
  const ignitionMs = isAtPad(burn.from) ? LIFTOFF_IGNITION_MS : IGNITION_MS;
  const travelMs = Math.min(
    TRAVEL_MS.longest,
    TRAVEL_MS.base + (burn.to - burn.from) * TRAVEL_MS.perStop,
  );
  const separationMs = ignitionMs + travelMs;
  return {
    ignitionMs,
    travelMs,
    separationMs,
    resultMs: separationMs + SEPARATION_TO_RESULT_MS,
    // Off the pad, the burn runs on until the smoke bank has drifted away.
    endMs: Math.max(
      separationMs + DEBRIS_LIFE_MS,
      isAtPad(burn.from) ? SMOKE.lifeMs : 0,
    ),
  };
}

/** How far through a climb the rocket has come, 0 to 1, a share of the time into it. */
function climbShareAt(timeShare: number): number {
  if (timeShare <= 0) return 0;
  if (timeShare >= 1) return 1;
  if (timeShare < ACCELERATE_SHARE)
    return ACCELERATE_DISTANCE * (timeShare / ACCELERATE_SHARE) ** 3;
  const easing = (timeShare - ACCELERATE_SHARE) / (1 - ACCELERATE_SHARE);
  return (
    ACCELERATE_DISTANCE + (1 - ACCELERATE_DISTANCE) * (1 - (1 - easing) ** 2)
  );
}

/**
 * Where a hit's burn leaves the foot of the rocket before its stage drops:
 * a stage short of where it is going, so that once the stage is gone, the
 * shorter rocket's foot is there without the rest of it moving.
 */
function separationPosition(burn: Burn): number {
  return Math.max(burn.from, burn.to - STAGE_HEIGHT / STOP_SPACING);
}

/** Where the foot of the rocket is along the route during a hit's burn. */
export function travelPosition(
  burn: Burn,
  beats: Beats,
  elapsed: number,
): number {
  if (elapsed >= beats.separationMs) return burn.to;
  const timeShare = (elapsed - beats.ignitionMs) / beats.travelMs;
  return (
    burn.from + (separationPosition(burn) - burn.from) * climbShareAt(timeShare)
  );
}

/** How far a scrubbed rocket stands off its place along its heading: lurching up to the drop, then what is left sinking back down. */
function scrubLurch(elapsed: number): number {
  if (elapsed < SPUTTER_SEPARATION_MS)
    return NUDGE * Math.sin((Math.PI / 2) * (elapsed / SPUTTER_SEPARATION_MS));
  const sinkShare = Math.min(
    1,
    (elapsed - SPUTTER_SEPARATION_MS) / (SPUTTER_MS - SPUTTER_SEPARATION_MS),
  );
  return (NUDGE + STAGE_HEIGHT) * (1 - sinkShare * sinkShare);
}

/** A puff of smoke: when and where it starts, how it drifts in art pixels a millisecond, how big it grows and how long it lasts. */
type Puff = {
  startMs: number;
  x: number;
  altitude: number;
  driftX: number;
  driftAltitude: number;
  largestRadius: number;
  lifeMs: number;
  isSoot: boolean;
};

/** The smoke a burn makes beyond liftoff's bank: a puff as the stage lets go, and soot coughed out by a scrub. */
function puffsOf(burn: Burn, beats: Beats, separationFoot: ArcPoint): Puff[] {
  const puffs: Puff[] = [];
  const nozzle = arcPointAt(burn.from);
  if (burn.isScrub)
    for (let index = 0; index < 6; index += 1) {
      const side = index % 2 ? 1 : -1;
      puffs.push({
        startMs: index * 140,
        x: nozzle.x,
        altitude: nozzle.altitude - 4,
        driftX: side * 0.024 - Math.sin(nozzle.heading) * 0.03,
        driftAltitude: -Math.cos(nozzle.heading) * 0.024 + 0.008,
        largestRadius: 10 + (index % 2),
        lifeMs: 1400,
        isSoot: true,
      });
    }
  for (let index = 0; index < 4; index += 1) {
    const side = index % 2 ? 1 : -1;
    puffs.push({
      startMs: beats.separationMs,
      x: separationFoot.x + side * 6,
      altitude: separationFoot.altitude + STAGE_HEIGHT - index * 2,
      driftX: side * 0.04,
      driftAltitude: -0.016 * index,
      largestRadius: 8 + (index % 2),
      lifeMs: 1100,
      isSoot: burn.isScrub,
    });
  }
  return puffs;
}

/**
 * The smoke bank's puffs, rolling out of the flame trench one after another
 * to each side: the first run furthest along the ground, the later ones
 * fill in behind and pile up higher round the rocket. Fixed offsets scatter
 * how far each goes, how high and how big, so the bank billows instead of
 * lining up.
 */
const SMOKE_PUFFS = Array.from({ length: SMOKE.puffCount }, (_, index) => {
  const order = index / (SMOKE.puffCount - 1);
  const scatter = (index * 0.618034) % 1;
  const scatterToo = (index * 0.381966 + 0.27) % 1;
  return {
    side: index % 2 ? 1 : -1,
    reach: SMOKE.reach * (1 - order) ** 0.8 * (0.8 + 0.4 * scatter),
    height: SMOKE.height * (0.1 + 0.9 * scatterToo) * (0.35 + 0.65 * order),
    radius:
      SMOKE.smallestRadius +
      (SMOKE.largestRadius - SMOKE.smallestRadius) * (0.4 + 0.6 * scatter),
    startMs: order * SMOKE.rollOutMs,
  };
});

/** The smoke bank on this frame of liftoff: each puff rolling out, rising and swelling, and the whole bank thinning away at the end. */
export function smokeBankAt(
  elapsed: number,
): { x: number; altitude: number; radius: number; opacity: number }[] {
  const opacity = Math.min(
    1,
    Math.max(0, (SMOKE.lifeMs - elapsed) / SMOKE.fadeMs),
  );
  return SMOKE_PUFFS.filter((puff) => elapsed >= puff.startMs).map((puff) => {
    const age = elapsed - puff.startMs;
    return {
      x: puff.side * puff.reach * (1 - Math.exp(-age / SMOKE.rollMs)),
      altitude:
        puff.height * (1 - Math.exp(-age / SMOKE.climbMs)) +
        SMOKE.driftPerMs * age,
      radius: puff.radius * (0.4 + 0.6 * (1 - Math.exp(-age / SMOKE.swellMs))),
      opacity,
    };
  });
}

/**
 * The rocket on this frame: where its foot is along the route, how far it
 * stands off it, what its engine is doing, and the smoke, the falling stage
 * and the camera moves that go with it. With no burn under way it rests at
 * position.
 */
export function rocketOnFrame(
  position: number,
  stagesLeft: number,
  timeline: Timeline | null,
) {
  const elapsed = timeline?.elapsed ?? 0;
  const hasLeftPad = !isAtPad(position);
  let footPosition = position;
  let followedPosition = position;
  let lurch = 0;
  let stagesOnRocket = stagesLeft;
  let plumeLength = 0;
  let flame: "burn" | "sputter" | "idle" | "none" = hasLeftPad
    ? "idle"
    : "none";
  let puffs: Puff[] = [];
  let debris: {
    x: number;
    altitude: number;
    angle: number;
    opacity: number;
    isScorched: boolean;
  } | null = null;
  let shake = 0;
  let flashOpacity = 0;
  // How far the camera has gone from framing the rocket on the pad to framing its flight.
  let flightShare = hasLeftPad ? 1 : 0;
  let smokeBank: ReturnType<typeof smokeBankAt> = [];
  let engineGlowOnSmoke = 0;
  if (timeline) {
    const { burn: running, stagesBefore } = timeline;
    const beats = beatsOf(running);
    const hasSeparated = elapsed >= beats.separationMs;
    stagesOnRocket = stagesBefore - (hasSeparated ? 1 : 0);
    let separationFoot: ArcPoint;
    if (running.isScrub) {
      footPosition = running.from;
      followedPosition = running.from;
      lurch = scrubLurch(elapsed);
      const isCoughing =
        elapsed < SPUTTER_MS * 0.8 && Math.floor(elapsed / 90) % 3 !== 1;
      flame = isCoughing ? "sputter" : isAtPad(running.from) ? "none" : "idle";
      const point = arcPointAt(running.from);
      separationFoot = {
        ...point,
        x: point.x + Math.sin(point.heading) * NUDGE,
        altitude: point.altitude + Math.cos(point.heading) * NUDGE,
      };
    } else {
      footPosition = travelPosition(running, beats, elapsed);
      const settleShare = Math.min(
        1,
        Math.max(0, (elapsed - beats.separationMs) / CAMERA_SETTLE_MS),
      );
      followedPosition =
        elapsed < beats.separationMs
          ? footPosition
          : separationPosition(running) +
            (running.to - separationPosition(running)) *
              easeInOutCubic(settleShare);
      plumeLength =
        PLUME_LENGTH *
        (elapsed < beats.ignitionMs
          ? elapsed / beats.ignitionMs
          : Math.max(
              0,
              1 - Math.max(0, elapsed - beats.separationMs) / CUTOFF_MS,
            ));
      flame = elapsed < beats.separationMs + CUTOFF_MS / 2 ? "burn" : "idle";
      separationFoot = arcPointAt(separationPosition(running));
      if (isAtPad(running.from)) {
        shake = Math.max(0, 1 - elapsed / SHAKE_MS);
        flashOpacity = 0.85 * Math.max(0, 1 - elapsed / FLASH_MS);
        flightShare = easeInOutCubic(
          Math.min(
            1,
            Math.max(
              0,
              (elapsed - beats.ignitionMs - LIFTOFF_ZOOM.delayMs) /
                LIFTOFF_ZOOM.durationMs,
            ),
          ),
        );
        smokeBank = smokeBankAt(elapsed);
        // The engine lights the smoke pink while it burns low over it.
        engineGlowOnSmoke =
          flame === "burn"
            ? Math.max(
                0,
                1 -
                  arcPointAt(footPosition).altitude /
                    ENGINE_LIGHT.fadedByAltitude,
              )
            : 0;
      }
    }
    puffs = puffsOf(running, beats, separationFoot);
    const debrisAge = elapsed - beats.separationMs;
    if (debrisAge >= 0 && debrisAge < DEBRIS_LIFE_MS) {
      const along = {
        x: Math.sin(separationFoot.heading),
        altitude: Math.cos(separationFoot.heading),
      };
      // Stages alternate which side they fall away to and which way they turn.
      const side = running.stageIndex % 2 ? 1 : -1;
      // A stage dropped on the pad tips off the side of the platform instead of falling back through it.
      const isDroppedOnPad = isAtPad(running.from) && running.isScrub;
      const fallenBack =
        SPENT_STAGE_HEIGHT / 2 -
        (isDroppedOnPad ? 0 : DEBRIS.fallBackSpeed * debrisAge);
      const drifted =
        DEBRIS.driftSpeed * debrisAge * side * (isDroppedOnPad ? 3 : 1);
      debris = {
        x: separationFoot.x + along.x * fallenBack - along.altitude * drifted,
        altitude:
          separationFoot.altitude +
          along.altitude * fallenBack +
          along.x * drifted -
          DEBRIS.gravity * debrisAge ** 2,
        angle:
          (separationFoot.heading * 180) / Math.PI +
          side * DEBRIS.spinDegreesPerMs * debrisAge,
        opacity: 1 - (debrisAge / DEBRIS_LIFE_MS) ** 2,
        isScorched: running.isScrub,
      };
    }
  }
  // All the smoke on this frame, for the smoke canvas: liftoff's bank, and each puff from a separation or a scrub as it swells and thins.
  const smoke = [
    ...smokeBank.map((puff) => ({ ...puff, isSoot: false })),
    ...puffs.flatMap((puff) => {
      const age = elapsed - puff.startMs;
      if (age < 0 || age >= puff.lifeMs) return [];
      return [
        {
          x: puff.x + puff.driftX * age,
          altitude: puff.altitude + puff.driftAltitude * age,
          radius: Math.min(
            puff.largestRadius,
            SMALLEST_PUFF_RADIUS + Math.floor(age / PUFF_SWELL_MS),
          ),
          opacity: 0.9 * (1 - age / puff.lifeMs),
          isSoot: puff.isSoot,
        },
      ];
    }),
  ];
  const footOnRoute = arcPointAt(footPosition);
  const foot = {
    x: footOnRoute.x + Math.sin(footOnRoute.heading) * lurch,
    altitude: footOnRoute.altitude + Math.cos(footOnRoute.heading) * lurch,
  };
  const headingDegrees = (footOnRoute.heading * 180) / Math.PI;
  return {
    elapsed,
    hasLeftPad,
    footPosition,
    /** The route position the camera follows, which glides rather than jumps when a stage drops. */
    followedPosition,
    foot,
    headingDegrees,
    stagesOnRocket,
    plumeLength,
    flame,
    debris,
    smoke,
    engineGlowOnSmoke,
    /** How far the camera has gone from framing the rocket on the pad to framing its flight. */
    flightShare,
    shake,
    flashOpacity,
  };
}
