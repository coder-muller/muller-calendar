import type { Transition } from "motion/react"

import { EASE_OUT_STRONG } from "@/lib/motion"

/**
 * The springs of the grid. Damping ratio = damping / (2 * sqrt(stiffness *
 * mass)): the lift and the drop sit near 0.73 (about 3% overshoot, a visible
 * but small bounce, because the user's hand threw the card), the slot that
 * follows the snap is nearly critical (0.9: it chases, it never wobbles), the
 * resize is soft (0.85), and the ghost pop-in only breathes (0.55 on a 4%
 * scale change).
 */
/** Lifting the card, and also settling it into the slot (or back home). */
export const LIFT_SPRING = {
  type: "spring",
  stiffness: 520,
  damping: 30,
  mass: 0.8,
} as const satisfies Transition

/** The dashed slot that previews where the card will land. */
export const SLOT_SPRING = {
  type: "spring",
  stiffness: 700,
  damping: 38,
  mass: 0.7,
} as const satisfies Transition

/** The bottom edge of a block being resized, and the drag-to-create ghost. */
export const RESIZE_SPRING = {
  type: "spring",
  stiffness: 480,
  damping: 33,
  mass: 0.8,
} as const satisfies Transition

export const POP_SPRING = {
  type: "spring",
  stiffness: 600,
  damping: 24,
  mass: 0.8,
} as const satisfies Transition

/** Reduced motion: no tilt, no bounce, a short ease-out move. */
export const QUICK = {
  duration: 0.12,
  ease: EASE_OUT_STRONG,
} as const satisfies Transition

export function springOr(reduce: boolean, spring: Transition): Transition {
  return reduce ? QUICK : spring
}
