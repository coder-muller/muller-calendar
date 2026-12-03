/**
 * Shared numbers and tiny helpers of the time grid. Vertical positions are
 * always minutes of the day, turned into CSS with `--hour` (56px, or 52px on a
 * coarse pointer) so the grid scales with one variable and no JS measuring.
 */

export const MINUTES_PER_DAY = 24 * 60
export const SNAP_MINUTES = 15
/** A 5 minute event still gets a block this tall (in minutes). */
export const MIN_BLOCK_MINUTES = 20
/** Lanes of the all-day strip shown before the "+N" toggle. */
export const MAX_LANES = 3
/** Pointer travel (px) that turns a press into a drag. */
export const DRAG_THRESHOLD = 4
/** A touch that moves farther than this before the long press is a scroll. */
export const TOUCH_SLOP = 8
export const LONG_PRESS_MS = 400
export const HOURS = Array.from({ length: 24 }, (_, hour) => hour)

/** `minutes` from the top of the day as a CSS length. */
export function minutesToCss(minutes: number): string {
  return `calc(var(--hour) * ${minutes / 60})`
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

export function floorTo(value: number, step: number): number {
  return Math.floor(value / step) * step
}

export function ceilTo(value: number, step: number): number {
  return Math.ceil(value / step) * step
}
