import {
  type CSSProperties,
  memo,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { easeInOutCubic, prefersReducedMotion, tween } from "../animation";
import { stopIndexAt, STOPS } from "../game/journey";
import { PixelGroup, PixelSprite } from "../pixel/Sprite";
import { arcPointAt, arcPointsBetween, STOP_SPACING } from "../pixel/arc";
import {
  beatsOf,
  type Burn,
  ENGINE_LIGHT,
  isAtPad,
  rocketOnFrame,
  type Timeline,
  travelPosition,
} from "../pixel/burn";
import {
  cameraBetween,
  flightPixelSize,
  followCamera,
  overviewCamera,
  padFootScreenY,
  type View,
} from "../pixel/camera";
import {
  paintedClouds,
  paintedPlanets,
  rocketImage,
  spentStageImage,
} from "../pixel/images";
import { PAD_HEIGHT, ROCKET_FOOT } from "../pixel/padLayout";
import {
  ROCKET_CENTER_X,
  ROCKET_WIDTH,
  rocketHeight,
  SPENT_STAGE_HEIGHT,
} from "../pixel/rocket";
import {
  ATMOSPHERE,
  CLOUD_BANK,
  CLOUD_GRIDS,
  CLOUD_PIXEL,
  PLANETS,
} from "../pixel/scenery";
import { positiveModulo, starChanceAt } from "../pixel/sky";
import {
  FLAME_FRAMES,
  FLAME_PALETTE,
  IDLE_FLAME_FRAMES,
  PLUME,
  SPARKLE,
  SPARKLE_PALETTE,
} from "../pixel/sprites";
import { sfx } from "../sound";
import { type CrowdMood, PadScene } from "./PadScene";
import { SkyCanvas, SmokeCanvas } from "./SceneCanvases";
import { SkyLife } from "./Sky";

/** The camera pulling back over the whole route once the launch is over. */
const PULL_BACK_MS = 2600;
/** How wide the burning plume is at the nozzle, in art pixels. */
const PLUME_WIDTH = 30;

/** The plume's layers, outermost first: each narrower, shorter and brighter than the last. */
const PLUME_LAYERS = [
  { color: PLUME.edge, width: PLUME_WIDTH, opacity: 0.55 },
  { color: PLUME.pink, width: PLUME_WIDTH * 0.62, opacity: 0.9 },
  { color: PLUME.core, width: PLUME_WIDTH * 0.28, opacity: 1 },
];

/** The stars are far off: they drift this share of the way the camera moves, enough to feel the speed. */
const STAR_PARALLAX = 0.25;
/** However far the camera pulls back, the rocket is drawn at no less than this share of its size, so it can still be found at the end of its route. */
const SMALLEST_ROCKET_ZOOM = 0.15;
/** Stops closer together on screen than this, in screen pixels, are too crowded to name. */
const SMALLEST_STOP_NAME_SPACING = 45;
/** How long after a launch's scene first shows its planets are painted, out of the way of the first paint. */
const PLANET_PAINT_DELAY_MS = 1000;
/** The engine's flame is drawn this many art pixels to each of its own, to match the rocket's size. */
const FLAME_PIXEL = 2;

/** A sparkle's resting place as shares of the window, and when in its twinkle it starts. */
const SPARKLES = [
  { x: 0.12, y: 0.16, delay: 0 },
  { x: 0.83, y: 0.09, delay: -1.3 },
  { x: 0.64, y: 0.31, delay: -2.1 },
  { x: 0.27, y: 0.42, delay: -0.6 },
  { x: 0.93, y: 0.5, delay: -2.8 },
  { x: 0.05, y: 0.67, delay: -1.8 },
  { x: 0.48, y: 0.07, delay: -3.3 },
  { x: 0.74, y: 0.72, delay: -0.9 },
];

/** A stop's label: "Launch pad", "Atmosphere", "Moon", "Mars". */
const stopLabel = (name: string) => {
  const bare = name.replace(/^the /, "");
  return bare.charAt(0).toUpperCase() + bare.slice(1);
};

const LAST_STOP = STOPS.length - 1;

type Props = {
  /** Where the rocket rests along the route, in stops from the pad. */
  position: number;
  /** The stages still on the rocket under its capsule. */
  stagesLeft: number;
  /** The stage burning now; null between burns. */
  burn: Burn | null;
  /** Once the launch is over the camera pulls back over the whole route and says when it has; null until then. */
  pullBack: { hasPulledBack: boolean; onPulledBack: () => void } | null;
  /** The route ahead, and the ruler down the side, for a launch in play. */
  showsRoute: boolean;
};

/** A world point as SVG coordinates: x across, and down where altitude counts up. */
const svgPoint = (x: number, altitude: number) =>
  `${x.toFixed(1)},${(-altitude).toFixed(1)}`;

/** The route between two positions, as an SVG polyline. */
function routePoints(from: number, to: number): string {
  return arcPointsBetween(from, to, 6)
    .map((point) => svgPoint(point.x, point.altitude))
    .join(" ");
}

/** The burning plume as an outline along the route behind the nozzle, widest at the nozzle and tapering to a point. */
function plumeOutline(nozzle: number, length: number, width: number): string {
  const tail = Math.max(0, nozzle - length / STOP_SPACING);
  const points = arcPointsBetween(nozzle, tail, 4);
  const left: string[] = [];
  const right: string[] = [];
  points.forEach((point, index) => {
    const half = (width / 2) * (1 - index / (points.length - 1)) ** 0.6;
    const acrossX = Math.cos(point.heading) * half;
    const acrossAltitude = -Math.sin(point.heading) * half;
    left.push(svgPoint(point.x - acrossX, point.altitude - acrossAltitude));
    right.push(svgPoint(point.x + acrossX, point.altitude + acrossAltitude));
  });
  return [...left, ...right.reverse()].join(" ");
}

/**
 * The launch at dusk, filmed. The rocket stands fully built on the pad;
 * each burn drives it further along one long curving route, straight up
 * through the cloud bank and then turning over into space, its plume
 * bending with the arc and a glowing trail left behind, the spent stage
 * tumbling away at the end. A scrub only coughs and drops its stage
 * scorched. The camera rides with the rocket between questions, and once
 * the launch is over it pulls back over the whole route from the pad to
 * wherever the rocket got to. Reduced motion skips straight to the end of
 * each move.
 */
export function MissionScene({
  position,
  stagesLeft,
  burn,
  pullBack,
  showsRoute,
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View | null>(null);
  const [timeline, setTimeline] = useState<Timeline | null>(null);
  const [pullBackProgress, setPullBackProgress] = useState<number | null>(null);
  // React's ids carry punctuation that an SVG url() reference can't hold.
  const glowId = `nozzle-glow-${useId().replace(/\W/g, "")}`;

  // Measured before the first paint, so the scene never shows a frame of bare
  // sky as it mounts. The first measure can come too early: Safari applies no
  // styles at all while a stylesheet in the head is still loading, and an art
  // pixel then measures 0, which the scene would divide by. Until there is a
  // size to draw at, the scene waits, and measures again as its box changes
  // and when the page finishes loading.
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const measure = () => {
      const style = getComputedStyle(root);
      const length = (name: string) =>
        parseFloat(style.getPropertyValue(name)) || 0;
      const artPixelSize = length("--art-pixel-size");
      if (artPixelSize <= 0 || !root.clientWidth || !root.clientHeight) return;
      setView({
        width: root.clientWidth,
        height: root.clientHeight,
        artPixelSize,
        groundHeight: length("--ground-height"),
        overviewInsets: {
          top: length("--overview-inset-top"),
          right: length("--overview-inset-right"),
          bottom: length("--overview-inset-bottom"),
          left: length("--overview-inset-left"),
        },
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    window.addEventListener("load", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("load", measure);
    };
  }, []);

  // A launch in play will fly past the planets, so they are painted once the first screen is up rather than in the middle of liftoff.
  useEffect(() => {
    if (!showsRoute) return;
    const handle = window.setTimeout(paintedPlanets, PLANET_PAINT_DELAY_MS);
    return () => clearTimeout(handle);
  }, [showsRoute]);

  // A burn plays to its end even once its result is up, so the spent stage can finish tumbling away; only another burn or leaving cuts it short.
  const cancelTimelineRef = useRef(() => {});
  useEffect(() => () => cancelTimelineRef.current(), []);
  const startBurn = useEffectEvent((): (() => void) => {
    if (!burn) return () => {};
    const startedBurn = burn;
    if (prefersReducedMotion()) {
      startedBurn.onFinished();
      return () => {};
    }
    const beats = beatsOf(startedBurn);
    const stagesBefore = stagesLeft;
    if (startedBurn.isScrub) sfx.sputter();
    else if (isAtPad(startedBurn.from))
      sfx.liftoff((beats.ignitionMs + beats.travelMs) / 1000);
    else sfx.burn((beats.ignitionMs + beats.travelMs) / 1000);
    let stopsPassed = stopIndexAt(startedBurn.from);
    let hasSeparated = false;
    let hasFinished = false;
    return tween(
      beats.endMs,
      (progress) => {
        const elapsed = progress * beats.endMs;
        setTimeline({ burn: startedBurn, stagesBefore, elapsed });
        if (!startedBurn.isScrub) {
          const reached = travelPosition(startedBurn, beats, elapsed);
          while (stopsPassed < stopIndexAt(reached)) {
            stopsPassed += 1;
            sfx.passStop(stopsPassed);
          }
        }
        if (!hasSeparated && elapsed >= beats.separationMs) {
          hasSeparated = true;
          sfx.separate();
        }
        if (!hasFinished && elapsed >= beats.resultMs) {
          hasFinished = true;
          startedBurn.onFinished();
        }
      },
      () => setTimeline(null),
    );
  });
  const burningStageIndex = burn?.stageIndex ?? null;
  useEffect(() => {
    if (burningStageIndex === null) return;
    cancelTimelineRef.current();
    cancelTimelineRef.current = startBurn();
  }, [burningStageIndex]);

  const isPullingBack = pullBack !== null;
  const finishPullBack = useEffectEvent(() => pullBack?.onPulledBack());
  // A launch that had already pulled back, as after a refresh, starts there
  // rather than flying the pull-back again.
  const pullBackMs = useEffectEvent(() =>
    prefersReducedMotion() || pullBack?.hasPulledBack ? 0 : PULL_BACK_MS,
  );
  useEffect(() => {
    if (!isPullingBack) return;
    const cancel = tween(pullBackMs(), setPullBackProgress, finishPullBack);
    return () => {
      cancel();
      setPullBackProgress(null);
    };
  }, [isPullingBack]);

  const {
    elapsed,
    hasLeftPad,
    footPosition,
    followedPosition,
    foot,
    headingDegrees,
    stagesOnRocket,
    plumeLength,
    flame,
    debris,
    smoke,
    engineGlowOnSmoke,
    flightShare,
    shake,
    flashOpacity,
  } = rocketOnFrame(position, stagesLeft, timeline);
  const isStandingOnPad = isAtPad(footPosition) && !timeline;
  const crowdMood: CrowdMood =
    timeline && isAtPad(timeline.burn.from)
      ? timeline.burn.isScrub
        ? "dismayed"
        : "cheering"
      : hasLeftPad
        ? "pleased"
        : "waiting";

  if (!view)
    return <div ref={rootRef} className="mission" aria-hidden="true" />;

  const artPixelSize = view.artPixelSize;
  const camera =
    pullBack && pullBackProgress !== null
      ? cameraBetween(
          followCamera(
            view,
            arcPointAt(position),
            rocketHeight(stagesOnRocket),
            hasLeftPad ? 1 : 0,
          ),
          overviewCamera(view, position),
          easeInOutCubic(pullBackProgress),
        )
      : followCamera(
          view,
          arcPointAt(followedPosition),
          rocketHeight(stagesOnRocket),
          flightShare,
        );
  const pixelsPerArtPixel = artPixelSize * camera.zoom;
  const isScaleSteady = !pullBack && (flightShare === 0 || flightShare === 1);
  // Lines along the route keep their width on screen however far the camera pulls back; only they read the zoom, so changing it restyles nothing else.
  const zoomStyle = { "--zoom": camera.zoom } as CSSProperties;
  const rocketScale = Math.max(1, SMALLEST_ROCKET_ZOOM / camera.zoom);
  const shakeAmplitude = artPixelSize * 2 * shake;
  const translateX = Math.round(
    camera.anchorX -
      camera.x * pixelsPerArtPixel +
      (Math.floor(elapsed / 50) % 2 ? 1 : -1) * shakeAmplitude,
  );
  const translateY = Math.round(
    camera.anchorY +
      camera.altitude * pixelsPerArtPixel +
      (Math.floor(elapsed / 70) % 2 ? 1 : -1) * shakeAmplitude * 0.5,
  );
  // The pad and the sky over it, from the soil up a window high, are in sight until the camera climbs clear of them.
  const padSkyTop = translateY - padFootScreenY(view) * camera.zoom;
  const padSkyBottom =
    translateY + (view.height - padFootScreenY(view)) * camera.zoom;
  const isPadInView = padSkyTop < view.height && padSkyBottom > 0;
  // The soil runs on below the pad without end; only the part on screen is drawn.
  const soilTop = translateY + (PAD_HEIGHT - ROCKET_FOOT.y) * pixelsPerArtPixel;
  const toScreen = (x: number, altitude: number) => ({
    left: translateX + x * pixelsPerArtPixel,
    top: translateY - altitude * pixelsPerArtPixel,
  });
  // The sky's pixels are the world's art pixels on the pad and in flight, and no finer than flight's while the camera pulls back further.
  const skyPixel = Math.min(
    artPixelSize,
    Math.max(flightPixelSize(view), Math.round(pixelsPerArtPixel)),
  );
  // The sky canvas sits a fraction of a pixel off the window, so its pixels stay on the world's grid as the camera moves.
  const canvasOffsetX = -positiveModulo(-translateX, skyPixel);
  const canvasOffsetY = -positiveModulo(-translateY, skyPixel);
  const canvasColumns = Math.ceil(view.width / skyPixel) + 1;
  const canvasRows = Math.ceil(view.height / skyPixel) + 1;
  const canvasStyle = {
    width: canvasColumns * skyPixel,
    height: canvasRows * skyPixel,
    transform: `translate(${canvasOffsetX}px, ${canvasOffsetY}px)`,
  };
  const toCanvas = (x: number, altitude: number) => {
    const place = toScreen(x, altitude);
    return {
      column: (place.left - canvasOffsetX) / skyPixel,
      row: (place.top - canvasOffsetY) / skyPixel,
    };
  };

  // Each stop's name: under the pad, on the edge of space beside the route, and by each planet on the side away from the route.
  const labels = [
    { stopIndex: 0, x: 0, altitude: -22, isAbove: false },
    {
      stopIndex: 1,
      x: ATMOSPHERE.x + 40,
      altitude: ATMOSPHERE.altitude + 4,
      isAbove: false,
    },
    ...PLANETS.map((shown) => ({
      stopIndex: shown.stopIndex,
      x: shown.x,
      altitude: shown.isNamedAbove
        ? shown.altitude + shown.radius + 6
        : shown.altitude - shown.radius - 8,
      isAbove: shown.isNamedAbove,
    })),
  ];
  const hasPulledBack = pullBack?.hasPulledBack ?? false;
  const reachedStopIndex = stopIndexAt(position);
  // Pulled back far enough, the stops crowd together; the ruler down the side still names them all.
  const hasRoomForStopNames =
    STOP_SPACING * pixelsPerArtPixel >= SMALLEST_STOP_NAME_SPACING;
  const flameGrid =
    flame === "burn"
      ? FLAME_FRAMES[Math.floor(elapsed / 70) % FLAME_FRAMES.length]
      : IDLE_FLAME_FRAMES[Math.floor(elapsed / 90) % IDLE_FLAME_FRAMES.length];

  return (
    <div
      ref={rootRef}
      className="mission"
      role="img"
      aria-label={
        isStandingOnPad
          ? "The rocket standing on the launch pad at dusk."
          : `The rocket on its way out, past ${stopLabel(STOPS[stopIndexAt(footPosition)].name)}.`
      }
    >
      <SkyCanvas
        style={canvasStyle}
        columns={canvasColumns}
        rows={canvasRows}
        topAltitude={(translateY - canvasOffsetY) / pixelsPerArtPixel}
        altitudePerRow={skyPixel / pixelsPerArtPixel}
        leftColumn={Math.round((canvasOffsetX - translateX) / skyPixel)}
        pixelSize={skyPixel}
        starShiftX={translateX * STAR_PARALLAX - canvasOffsetX}
        starShiftY={translateY * STAR_PARALLAX - canvasOffsetY}
      />
      {SPARKLES.map((sparkle, index) => {
        const left = positiveModulo(
          sparkle.x * view.width + translateX * STAR_PARALLAX,
          view.width,
        );
        const top = positiveModulo(
          sparkle.y * view.height + translateY * STAR_PARALLAX,
          view.height,
        );
        if (starChanceAt((translateY - top) / pixelsPerArtPixel) < 0.2)
          return null;
        return (
          <div
            key={index}
            className="sparkle"
            style={{ left, top, animationDelay: `${sparkle.delay}s` }}
          >
            <PixelSprite
              grid={SPARKLE}
              palette={SPARKLE_PALETTE}
              pixelSize={skyPixel}
            />
          </div>
        );
      })}

      <div
        className={`mission-world${isScaleSteady ? " following" : ""}`}
        style={
          {
            // Translated only, never scaled: each layer draws itself at the
            // camera's zoom. A scaled world is its full unzoomed size
            // underneath, about 40,000 x 22,500 CSS pixels, and as the camera
            // pulls back over a long route WebKit can try to back all of it,
            // gigabytes, until the page is killed. An iPhone did, past Jupiter.
            transform: `translate(${translateX}px, ${translateY}px)`,
          } as CSSProperties
        }
      >
        <div
          className={`sky-life${isPadInView ? "" : " resting"}`}
          style={{
            left: (-view.width / 2) * camera.zoom,
            top: -padFootScreenY(view) * camera.zoom,
            width: view.width,
            height: view.height,
            transform: `scale(${camera.zoom})`,
            transformOrigin: "0 0",
          }}
        >
          <SkyLife artPixelSize={artPixelSize} />
        </div>
        <WorldLayer artPixelSize={pixelsPerArtPixel}>
          <line
            className="atmosphere-line"
            style={zoomStyle}
            x1={-8000}
            x2={12000}
            y1={-ATMOSPHERE.altitude}
            y2={-ATMOSPHERE.altitude}
          />
          <Scenery
            isInFront={false}
            hasPlanets={hasLeftPad || timeline !== null || pullBack !== null}
          />
        </WorldLayer>
        <WorldLayer artPixelSize={pixelsPerArtPixel}>
          <g transform={`translate(${-ROCKET_FOOT.x} ${-ROCKET_FOOT.y})`}>
            <PadScene
              standingRocketHeight={
                isStandingOnPad ? rocketHeight(stagesOnRocket) : null
              }
              mood={crowdMood}
              isInView={isPadInView}
            />
          </g>
        </WorldLayer>
        <WorldLayer artPixelSize={pixelsPerArtPixel}>
          <defs>
            <radialGradient id={glowId}>
              <stop offset="0" stopColor={PLUME.pink} stopOpacity={0.55} />
              <stop offset="0.5" stopColor={PLUME.lilac} stopOpacity={0.22} />
              <stop offset="1" stopColor={PLUME.edge} stopOpacity={0} />
            </radialGradient>
          </defs>
          {showsRoute && footPosition < LAST_STOP && (
            <polyline
              className="route-ahead"
              style={zoomStyle}
              points={routePoints(footPosition, LAST_STOP)}
            />
          )}
          {!isAtPad(footPosition) && (
            <>
              <polyline
                className="route-flown glow"
                style={zoomStyle}
                points={routePoints(0, footPosition)}
              />
              <polyline
                className="route-flown core"
                style={zoomStyle}
                points={routePoints(0, footPosition)}
              />
            </>
          )}
          {plumeLength > 0 &&
            PLUME_LAYERS.map((layer) => (
              <polygon
                key={layer.color}
                points={plumeOutline(
                  footPosition,
                  plumeLength * (layer.width / PLUME_WIDTH) ** 0.3,
                  layer.width * (1 + 0.08 * Math.sin(elapsed / 40)),
                )}
                fill={layer.color}
                opacity={layer.opacity}
              />
            ))}
          {flame !== "none" && (
            <circle
              cx={foot.x}
              cy={-foot.altitude}
              r={
                (flame === "burn" ? 60 + 4 * Math.sin(elapsed / 55) : 24) *
                rocketScale
              }
              fill={`url(#${glowId})`}
            />
          )}
          {debris && (
            <g
              opacity={debris.opacity}
              transform={`translate(${debris.x} ${-debris.altitude}) rotate(${debris.angle}) translate(${-ROCKET_CENTER_X} ${SPENT_STAGE_HEIGHT / 2})`}
            >
              <image
                href={spentStageImage(debris.isScorched)}
                y={-SPENT_STAGE_HEIGHT}
                width={ROCKET_WIDTH}
                height={SPENT_STAGE_HEIGHT}
              />
            </g>
          )}
          <g
            transform={`translate(${foot.x} ${-foot.altitude}) rotate(${headingDegrees}) scale(${rocketScale}) translate(${-ROCKET_CENTER_X} 0)`}
          >
            <g
              transform={`translate(${ROCKET_CENTER_X} 0) scale(${FLAME_PIXEL})`}
            >
              {flame === "idle" && !timeline ? (
                IDLE_FLAME_FRAMES.map((grid, index) => (
                  <PixelGroup
                    key={index}
                    className={`idle-flame frame-${index}`}
                    grid={grid}
                    palette={FLAME_PALETTE}
                    x={-grid[0].length / 2}
                  />
                ))
              ) : flame !== "none" ? (
                <PixelGroup
                  grid={flameGrid}
                  palette={FLAME_PALETTE}
                  x={-flameGrid[0].length / 2}
                />
              ) : null}
            </g>
            <image
              href={rocketImage(stagesOnRocket)}
              y={-rocketHeight(stagesOnRocket)}
              width={ROCKET_WIDTH}
              height={rocketHeight(stagesOnRocket)}
            />
          </g>
        </WorldLayer>
        <WorldLayer artPixelSize={pixelsPerArtPixel}>
          <Scenery isInFront hasPlanets={false} />
        </WorldLayer>
      </div>
      {soilTop < view.height && (
        <div
          className="soil"
          style={
            {
              "--art-pixel-size": pixelsPerArtPixel,
              left: 0,
              top: soilTop,
              width: view.width,
              height: view.height - soilTop,
              backgroundPosition: `${translateX}px 0`,
            } as CSSProperties
          }
        />
      )}

      {smoke.length > 0 && (
        <SmokeCanvas
          style={canvasStyle}
          columns={canvasColumns}
          rows={canvasRows}
          puffs={smoke.map((puff) => {
            const centre = toCanvas(puff.x, puff.altitude);
            const radius = Math.max(
              1,
              Math.round((puff.radius * pixelsPerArtPixel) / skyPixel),
            );
            return {
              left: Math.round(centre.column) - radius,
              top: Math.round(centre.row) - radius,
              radius,
              opacity: puff.opacity,
              isSoot: puff.isSoot,
            };
          })}
          glow={
            engineGlowOnSmoke > 0
              ? {
                  ...toCanvas(foot.x, foot.altitude),
                  radius: (ENGINE_LIGHT.reach * pixelsPerArtPixel) / skyPixel,
                  strength: engineGlowOnSmoke,
                }
              : null
          }
        />
      )}
      <div className="mission-labels" aria-hidden="true">
        {labels.map((label) => {
          const place = toScreen(label.x, label.altitude);
          const isOffScreen =
            place.left < -200 ||
            place.left > view.width + 200 ||
            place.top < -40 ||
            place.top > view.height + 40;
          // The pad needs no name until the camera pulls back and it is a speck at the foot of the route.
          if (isOffScreen || (label.stopIndex === 0 && !pullBack)) return null;
          const isHere = hasPulledBack && label.stopIndex === reachedStopIndex;
          if (!isHere && !hasRoomForStopNames) return null;
          const state = isHere
            ? " here"
            : label.stopIndex <= stopIndexAt(footPosition)
              ? " passed"
              : "";
          return (
            <span
              key={label.stopIndex}
              className={`stop-label${label.isAbove ? " above" : ""}${state}`}
              style={place}
            >
              {stopLabel(STOPS[label.stopIndex].name)}
            </span>
          );
        })}
      </div>
      {showsRoute && (
        <RouteRuler
          position={footPosition}
          reachedStopIndex={hasPulledBack ? reachedStopIndex : null}
        />
      )}
      <div className="mission-flash" style={{ opacity: flashOpacity }} />
    </div>
  );
}

/** A layer of the world as SVG in art pixels, x across and y down from the foot of the rocket on the pad. */
function WorldLayer({
  artPixelSize,
  children,
}: {
  artPixelSize: number;
  children: ReactNode;
}) {
  return (
    <svg
      className="world-layer"
      width={1}
      height={1}
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <g transform={`scale(${artPixelSize})`}>{children}</g>
    </svg>
  );
}

/** What never moves, as images in the world's art pixels: behind the rocket the planets, once a launch is flying, and the back of the cloud bank; in front of it the rest of the bank. */
const Scenery = memo(function Scenery({
  isInFront,
  hasPlanets,
}: {
  isInFront: boolean;
  hasPlanets: boolean;
}) {
  return (
    <>
      {hasPlanets &&
        paintedPlanets().map((image, index) => {
          const shown = PLANETS[index];
          return (
            <image
              key={shown.stopIndex}
              href={image.href}
              x={Math.round(shown.x - image.width / 2)}
              y={Math.round(-shown.altitude - image.height / 2)}
              width={image.width}
              height={image.height}
            />
          );
        })}
      {CLOUD_BANK.filter((placed) => placed.isInFront === isInFront).map(
        (placed, index) => {
          const grid = CLOUD_GRIDS[placed.look];
          const width = grid[0].length * CLOUD_PIXEL;
          const height = grid.length * CLOUD_PIXEL;
          return (
            <image
              key={index}
              href={paintedClouds()[placed.look]}
              x={placed.x - width / 2}
              y={-placed.altitude - height}
              width={width}
              height={height}
            />
          );
        },
      )}
    </>
  );
});

/** Pad to Neptune down the side: a mark for each stop, filling as the rocket goes, the stop it reached lit up once the camera has pulled back. */
function RouteRuler({
  position,
  reachedStopIndex,
}: {
  position: number;
  reachedStopIndex: number | null;
}) {
  return (
    <div className="route-ruler" aria-hidden="true">
      <div className="ruler-track">
        <div
          className="ruler-fill"
          style={{ height: `${(position / LAST_STOP) * 100}%` }}
        />
      </div>
      {STOPS.map((stop, index) => (
        <div
          key={stop.name}
          className={`ruler-stop${index <= stopIndexAt(position) ? " passed" : ""}${index === reachedStopIndex ? " here" : ""}`}
          style={{ bottom: `${(index / LAST_STOP) * 100}%` }}
        >
          <span className="ruler-name">{stopLabel(stop.name)}</span>
          <span className="ruler-tick" />
        </div>
      ))}
      <div
        className="ruler-marker"
        style={{ bottom: `${(position / LAST_STOP) * 100}%` }}
      />
    </div>
  );
}
