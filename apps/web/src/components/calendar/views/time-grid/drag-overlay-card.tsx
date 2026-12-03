import { useEffect, useRef } from "react"
import { animate } from "motion/react"

import { cn } from "@workspace/ui/lib/utils"

import { calendarColorStyle } from "@/lib/calendar/colors"
import { formatTimeRange } from "@/lib/calendar/dates"
import type { VisibleEvent } from "@/lib/calendar/types"

import { cardPadding, EventCardBody } from "./event-card"
import { LIFT_SPRING } from "./springs"

/** The tilt (degrees) and growth of a picked-up card. */
const LIFT_TILT = -1
const LIFT_SCALE = 1.03

/**
 * The card a drag lifts. On pick-up it springs to a slightly larger,
 * slightly tilted card with a deeper shadow and a chip with the time it
 * would take; the drop animation (see `use-event-dnd`) reaches the `data-lift*`
 * parts to settle them. Reduced motion: no scale, no tilt, just the shadow.
 */
export function DragOverlayCard({
  event,
  start,
  end,
  minutes,
  columns,
  compact,
  narrow,
  chipBelow,
  reduce,
}: {
  event: VisibleEvent
  start: Date
  end: Date
  minutes: number
  columns: number
  compact: boolean
  narrow: boolean
  /** The chip flips under the card near the top of the grid. */
  chipBelow: boolean
  reduce: boolean
}) {
  const style = calendarColorStyle(event.calendar.color)
  const liftRef = useRef<HTMLDivElement>(null)
  const shadowRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const lift = liftRef.current
    const shadow = shadowRef.current
    if (!lift || !shadow) {
      return undefined
    }
    const controls = [
      animate(shadow, { opacity: 1 }, { duration: 0.15 }),
      ...(reduce
        ? []
        : [
            animate(
              lift,
              { scale: LIFT_SCALE, rotate: LIFT_TILT },
              LIFT_SPRING
            ),
          ]),
    ]
    return () => {
      for (const control of controls) {
        control.stop()
      }
    }
  }, [reduce])

  return (
    <div className="relative size-full">
      <div ref={liftRef} data-lift className="absolute inset-0">
        <div
          ref={shadowRef}
          data-lift-shadow
          className="absolute inset-0 rounded-md opacity-0 shadow-xl"
        />
        <div
          className={cn(
            "relative flex size-full flex-col overflow-hidden rounded-md border-l-[3px] bg-card px-1.5 text-left select-none",
            cardPadding(minutes, compact, narrow),
            style.accent
          )}
        >
          <EventCardBody
            event={event}
            minutes={minutes}
            columns={columns}
            compact={compact}
            narrow={narrow}
          />
        </div>
      </div>
      <span
        data-lift-chip
        className={cn(
          "absolute left-0 rounded-md bg-primary px-1.5 py-0.5 font-mono text-[11px] leading-4 whitespace-nowrap text-primary-foreground tabular-nums shadow-sm",
          chipBelow ? "top-full mt-2" : "bottom-full mb-2"
        )}
      >
        {formatTimeRange(start, end)}
      </span>
    </div>
  )
}
