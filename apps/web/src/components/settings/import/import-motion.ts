import { EASE_OUT_STRONG } from "@/lib/motion"

/**
 * The timeline of the card turning into its next step (seconds).
 *
 *   0ms    old content starts leaving (fade, 100ms, out of the flow at once)
 *   0ms    card height starts moving to the new content (150-250ms, by delta)
 *   40ms   new content starts arriving (fade, 160ms)
 *   200ms  everything at rest
 *
 * Opacity and one container height only: the content itself never moves.
 */
export const STEP_EXIT = { duration: 0.1, ease: EASE_OUT_STRONG } as const
export const STEP_ENTER = {
  duration: 0.16,
  delay: 0.04,
  ease: EASE_OUT_STRONG,
} as const

/** Height changes under this many pixels are not worth a tween. */
const MIN_MORPH_PX = 8

/** The height tween scales with how far the card has to travel. */
export function morphDuration(delta: number): number {
  const distance = Math.abs(delta)
  if (distance < MIN_MORPH_PX) return 0
  return Math.min(0.25, Math.max(0.15, distance / 500))
}
