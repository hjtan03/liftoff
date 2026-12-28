import { type CSSProperties, useLayoutEffect, useRef } from "react";
import { ENGINE_LIGHT } from "../pixel/burn";
import { smokePuffCanvas } from "../pixel/images";
import { paintSky } from "../pixel/sky";

/** The sky canvas, repainted whenever what it shows changes. */
export function SkyCanvas({
  style,
  columns,
  rows,
  topAltitude,
  altitudePerRow,
  leftColumn,
  pixelSize,
  starShiftX,
  starShiftY,
}: {
  style: CSSProperties;
  columns: number;
  rows: number;
  topAltitude: number;
  altitudePerRow: number;
  leftColumn: number;
  pixelSize: number;
  starShiftX: number;
  starShiftY: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<ImageData | null>(null);
  // Painted before the browser shows the frame, so the sky never lags the world it sits behind.
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    if (canvas.width !== columns) canvas.width = columns;
    if (canvas.height !== rows) canvas.height = rows;
    if (imageRef.current?.width !== columns || imageRef.current.height !== rows)
      imageRef.current = context.createImageData(columns, rows);
    paintSky(imageRef.current, {
      topAltitude,
      altitudePerRow,
      leftColumn,
      pixelSize,
      starShiftX,
      starShiftY,
    });
    context.putImageData(imageRef.current, 0, 0);
  }, [
    columns,
    rows,
    topAltitude,
    altitudePerRow,
    leftColumn,
    pixelSize,
    starShiftX,
    starShiftY,
  ]);
  return <canvas ref={canvasRef} className="mission-sky" style={style} />;
}

/**
 * A burn's smoke, painted fresh on every frame it lives, over the world so
 * the rocket climbs up out of it: each puff a pixel sprite at the canvas's
 * own pixel size, and the engine's light laid over the smoke only,
 * strongest at the nozzle.
 */
export function SmokeCanvas({
  style,
  columns,
  rows,
  puffs,
  glow,
}: {
  style: CSSProperties;
  columns: number;
  rows: number;
  puffs: {
    left: number;
    top: number;
    radius: number;
    opacity: number;
    isSoot: boolean;
  }[];
  glow: {
    column: number;
    row: number;
    radius: number;
    strength: number;
  } | null;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    if (canvas.width !== columns) canvas.width = columns;
    if (canvas.height !== rows) canvas.height = rows;
    context.clearRect(0, 0, columns, rows);
    context.imageSmoothingEnabled = false;
    for (const puff of puffs) {
      context.globalAlpha = puff.opacity;
      context.drawImage(
        smokePuffCanvas(puff.radius, puff.isSoot),
        puff.left,
        puff.top,
      );
    }
    context.globalAlpha = 1;
    if (glow) {
      const light = context.createRadialGradient(
        glow.column,
        glow.row,
        0,
        glow.column,
        glow.row,
        glow.radius,
      );
      light.addColorStop(
        0,
        `rgba(${ENGINE_LIGHT.rgb}, ${0.7 * glow.strength})`,
      );
      light.addColorStop(1, `rgba(${ENGINE_LIGHT.rgb}, 0)`);
      context.globalCompositeOperation = "source-atop";
      context.fillStyle = light;
      context.fillRect(0, 0, columns, rows);
      context.globalCompositeOperation = "source-over";
    }
  });
  return <canvas ref={canvasRef} className="mission-smoke" style={style} />;
}
