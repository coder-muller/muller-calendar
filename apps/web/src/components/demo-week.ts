/** Minutes after midnight for a clock time. */
export const at = (hour: number, minute = 0) => hour * 60 + minute

const FIRST_GAP = 0.052
const GAP_DECAY = 0.89

/**
 * The entrance wave of a demo week: events land in reading order, each
 * overlapping the one before it. Gaps shrink from ~52ms to ~26ms (a wave,
 * not a metronome), starting at `start` seconds.
 */
export function waveDelays(count: number, start: number): readonly number[] {
  const delays: number[] = []
  let next = start
  for (let index = 0; index < count; index += 1) {
    delays.push(next)
    next += FIRST_GAP * GAP_DECAY ** index
  }
  return delays
}
