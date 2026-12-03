import { memo } from "react"

import { formatTime, isSameDay, minutesOfDay } from "@/lib/calendar/dates"

import { minutesToCss } from "./geometry"
import { minuteToDate, useMinute } from "./use-clock"

/**
 * The now line. It owns its minute subscription, so the once-a-minute tick
 * re-renders only this node, never the grid. Position is a transform (no
 * layout); the line is solid with a dot on today's column, faintly dashed on
 * the other days, and a coral chip in the gutter reads the time.
 */
export const NowLine = memo(function NowLine({ days }: { days: Date[] }) {
  const now = minuteToDate(useMinute())
  const todayIndex = days.findIndex((day) => isSameDay(day, now))
  if (todayIndex === -1) {
    return null
  }

  const count = days.length
  const offset = minutesToCss(minutesOfDay(now))

  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 z-20 overflow-hidden"
    >
      <div
        className="absolute inset-x-0 top-0 h-0 will-change-transform"
        style={{ transform: `translateY(${offset})` }}
      >
        <div className="absolute top-0 left-0 flex w-(--gutter) -translate-y-1/2 justify-end pr-1 max-md:pr-0.5">
          <span className="rounded-md bg-calendar-now px-1 py-px font-mono text-[11px] leading-4 text-primary-foreground tabular-nums max-md:px-[3px] max-md:text-[10px]">
            {formatTime(now)}
          </span>
        </div>
        <div className="absolute inset-y-0 right-0 left-(--gutter)">
          {count > 1 && (
            <div className="absolute inset-x-0 top-0 -translate-y-1/2 border-t border-dashed border-calendar-now/50" />
          )}
          <div
            className="absolute top-0 h-0.5 -translate-y-1/2 rounded-full bg-calendar-now"
            style={{
              left: `${(todayIndex / count) * 100}%`,
              width: `${100 / count}%`,
            }}
          >
            <span className="absolute top-1/2 -left-1 size-2.5 -translate-y-1/2 rounded-full bg-calendar-now" />
          </div>
        </div>
      </div>
    </div>
  )
})
