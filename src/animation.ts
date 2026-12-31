/** Runs onFrame with progress 0..1 on each animation frame; returns a cancel function. A zero duration completes at once. */
export function tween(
  durationMs: number,
  onFrame: (progress: number) => void,
  onDone?: () => void,
): () => void {
  if (durationMs <= 0) {
    onFrame(1);
    onDone?.();
    return () => {};
  }
  let frameHandle = 0;
  const startedAt = performance.now();
  const step = (now: number) => {
    const progress = Math.min(1, Math.max(0, (now - startedAt) / durationMs));
    onFrame(progress);
    if (progress < 1) frameHandle = requestAnimationFrame(step);
    else onDone?.();
  };
  frameHandle = requestAnimationFrame(step);
  return () => cancelAnimationFrame(frameHandle);
}

/** Fast at first, settling gently: for something arriving. */
export function easeOutCubic(progress: number): number {
  return 1 - Math.pow(1 - progress, 3);
}

/** Eases in and out: for something, the camera say, that moves from one rest to another. */
export function easeInOutCubic(progress: number): number {
  return progress < 0.5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;
}

/** Whether the player has asked their device for less motion; asked each time, since they can change it mid-game. */
export function prefersReducedMotion(): boolean {
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}
