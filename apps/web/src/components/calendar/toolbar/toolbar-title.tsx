import { AnimatePresence, m, useReducedMotion } from "motion/react"

import type { CalendarDirection } from "@/components/calendar/use-calendar-nav"
import { EASE_OUT_STRONG } from "@/lib/motion"

/** Half of what the grid travels (16px): the title follows it, more quietly. */
const TRAVEL = 8

/**
 * "Dezembro de 2026" and what exactly is on screen. When either text changes
 * the new one fades in from the side the grid came from (next: from the
 * right, previous: from the left). It is the support to the grid's lead: half
 * the distance, no exit, so a key held down never waits on it. The first
 * paint and a view switch (no direction) do not travel at all.
 */
export function ToolbarTitle({
  title,
  range,
  direction,
}: {
  title: string
  range: string
  direction: CalendarDirection
}) {
  const reduce = useReducedMotion() ?? false
  const from = reduce ? 0 : direction * TRAVEL
  const transition = { duration: 0.18, ease: EASE_OUT_STRONG }

  return (
    <div aria-live="polite" className="flex min-w-0 flex-col">
      <h1 className="min-w-0 truncate font-display text-base leading-6 font-semibold tracking-tight md:text-lg">
        <AnimatePresence initial={false}>
          <m.span
            key={title}
            initial={{ opacity: 0, x: from }}
            animate={{ opacity: 1, x: 0 }}
            transition={transition}
            className="inline-block max-w-full truncate align-bottom"
          >
            {title}
          </m.span>
        </AnimatePresence>
      </h1>
      <p className="min-w-0 truncate text-xs leading-4 text-muted-foreground tabular-nums">
        <AnimatePresence initial={false}>
          <m.span
            key={range}
            initial={{ opacity: 0, x: from }}
            animate={{ opacity: 1, x: 0 }}
            transition={transition}
            className="inline-block max-w-full truncate align-bottom"
          >
            {range}
          </m.span>
        </AnimatePresence>
      </p>
    </div>
  )
}
