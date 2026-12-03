import { memo } from "react"
import { m } from "motion/react"
import type { CalendarColor } from "api/calendar-shared"

import { cn } from "@workspace/ui/lib/utils"

import { calendarColorStyle } from "@/lib/calendar/colors"
import { formatTimeRange } from "@/lib/calendar/dates"
import { layoutTimedDay } from "@/lib/calendar/layout"

import { MINUTES_PER_DAY } from "./geometry"
import { POP_SPRING, QUICK, RESIZE_SPRING } from "./springs"

/** Room the floating label needs above the ghost before it flips below. */
const LABEL_ROOM_MINUTES = 45
const INSIDE_RANGE_MINUTES = 30

/**
 * A block that is not an event (yet): the one being drawn by a gesture, or
 * the draft the sheet is editing. It is laid out with the same
 * `layoutTimedDay` as real events, so a ghost that crosses midnight splits
 * across the two columns. It pops in once on mount (a spring from 0.96, with
 * a breath of overshoot) and from then on its top and height spring to each
 * new snapped range. Position is in percent of the grid, so no measuring is
 * needed. Reduced motion: a plain short fade and ease.
 */
export const GhostBlock = memo(function GhostBlock({
  days,
  start,
  end,
  color,
  label,
  reduce,
}: {
  days: Date[]
  start: Date
  end: Date
  /** The calendar's colour; neutral ink when null. */
  color: CalendarColor | null
  /** A floating chip ("14:00 – 15:30 · 1 h 30 min"), for drags. */
  label?: string
  reduce: boolean
}) {
  const style = color ? calendarColorStyle(color) : null
  const item = { id: "ghost", start, end }
  const count = days.length
  let labelled = false

  return (
    <>
      {days.map((day, index) => {
        const [placement] = layoutTimedDay([item], day, { minMinutes: 15 })
        if (!placement) {
          return null
        }
        const showLabel = Boolean(label) && !labelled
        labelled = labelled || showLabel
        const labelBelow = placement.top < LABEL_ROOM_MINUTES
        const tall = placement.height >= INSIDE_RANGE_MINUTES
        const top = `${(placement.top / MINUTES_PER_DAY) * 100}%`
        const height = `${(placement.height / MINUTES_PER_DAY) * 100}%`

        return (
          <m.div
            key={day.getTime()}
            aria-hidden
            className="pointer-events-none absolute z-10 origin-top"
            style={{
              left: `${(index / count) * 100}%`,
              width: `${100 / count}%`,
            }}
            initial={{
              top,
              height,
              opacity: 0,
              scale: reduce ? 1 : 0.96,
            }}
            animate={{ top, height, opacity: 1, scale: 1 }}
            transition={
              reduce
                ? QUICK
                : {
                    default: RESIZE_SPRING,
                    scale: POP_SPRING,
                    opacity: { duration: 0.12 },
                  }
            }
          >
            <div
              className={cn(
                "absolute inset-x-px inset-y-px rounded-md bg-card",
                style
                  ? cn("border-l-[3px]", style.accent)
                  : "border border-dashed border-foreground/30",
                placement.continuesBefore && "rounded-t-none",
                placement.continuesAfter && "rounded-b-none"
              )}
            >
              <span
                className={cn(
                  "absolute inset-0 rounded-[inherit]",
                  style ? style.soft : "bg-foreground/[0.06]"
                )}
              />
              {!label && tall && (
                <span className="relative block truncate px-1.5 py-1 font-mono text-[11px] leading-tight text-muted-foreground tabular-nums">
                  {formatTimeRange(start, end)}
                </span>
              )}
            </div>
            {showLabel && (
              <span
                className={cn(
                  "absolute z-10 rounded-md bg-primary px-1.5 py-0.5 font-mono text-[11px] leading-4 whitespace-nowrap text-primary-foreground tabular-nums shadow-sm",
                  labelBelow ? "top-full mt-1" : "bottom-full mb-1",
                  index >= count / 2 ? "right-0" : "left-0"
                )}
              >
                {label}
              </span>
            )}
          </m.div>
        )
      })}
    </>
  )
})
