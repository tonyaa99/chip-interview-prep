/** Zoom steps for text-and-layout scaling (the conversation panel, the waveform viewers). */
export const ZOOM_LEVELS = [0.6, 0.75, 0.9, 1, 1.15, 1.3, 1.5, 1.75, 2] as const;
export const ZOOM_MIN = ZOOM_LEVELS[0];
export const ZOOM_MAX = ZOOM_LEVELS[ZOOM_LEVELS.length - 1]!;
export const ZOOM_DEFAULT = 1;

/** Keep a zoom factor in range, rounded to two decimals (so it saves and compares cleanly). */
export const clampZoom = (z: number): number => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z * 100) / 100));

/** The next larger step, or the maximum. */
export function zoomIn(z: number): number {
  return ZOOM_LEVELS.find((l) => l > z + 1e-9) ?? ZOOM_MAX;
}

/** The next smaller step, or the minimum. */
export function zoomOut(z: number): number {
  return [...ZOOM_LEVELS].reverse().find((l) => l < z - 1e-9) ?? ZOOM_MIN;
}

/** "115%" */
export const zoomPercent = (z: number): string => `${Math.round(z * 100)}%`;
