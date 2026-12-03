import { memo } from "react"
import type { CalendarColor } from "api/calendar-shared"

import { cn } from "@workspace/ui/lib/utils"

import { calendarColorStyle } from "@/lib/calendar/colors"
import { formatTimeRange } from "@/lib/calendar/dates"
import { layoutTimedDay } from "@/lib/calendar/layout"

import { minutesToCss } from "./geometry"

/** Room the floating label needs above the ghost before it flips below. */
const LABEL_ROOM_MINUTES = 45
const INSIDE_RANGE_MINUTES = 30

/**
 * A block that is not an event (yet): the one being drawn by a gesture, the
 * draft the sheet is editing, or the preview of an event being moved. It is
 * laid out with the same `layoutTimedDay` as real events, so a ghost that
 * crosses midnight splits across the two columns like the real thing. It
 * pops in once on mount and afterwards just follows its props.
 */
export const GhostBlock = memo(function GhostBlock({
  days,
  start,
  end,
  color,
  title,
  label,
}: {
  days: Date[]
  start: Date
  end: Date
  /** The calendar's colour; neutral ink when null. */
  color: CalendarColor | null
  title?: string
  /** A floating chip ("14:00 – 15:30 · 1 h 30 min"), for drags. */
  label?: string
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

        return (
          <div
            key={day.getTime()}
            aria-hidden
            className={cn(
              "pointer-events-none absolute z-10 origin-top animate-pop-in rounded-md bg-card",
              style
                ? cn("border-l-[3px]", style.accent)
                : "border border-dashed border-foreground/30",
              placement.continuesBefore && "rounded-t-none",
              placement.continuesAfter && "rounded-b-none"
            )}
            style={{
              top: `calc(${minutesToCss(placement.top)} + 1px)`,
              height: `calc(${minutesToCss(placement.height)} - 2px)`,
              left: `calc(${(index / count) * 100}% + 1px)`,
              width: `calc(${100 / count}% - 2px)`,
            }}
          >
            <span
              className={cn(
                "absolute inset-0 rounded-[inherit] transition-colors duration-150",
                style ? style.soft : "bg-foreground/[0.06]"
              )}
            />
            <span className="relative flex flex-col px-1.5 py-1 text-xs leading-tight">
              {title && <span className="truncate font-semibold">{title}</span>}
              {!label && tall && (
                <span className="truncate font-mono text-[11px] text-muted-foreground tabular-nums">
                  {formatTimeRange(start, end)}
                </span>
              )}
            </span>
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
          </div>
        )
      })}
    </>
  )
})
