import { memo } from "react"

import { formatHourLabel, formatHourLabelShort } from "@/lib/calendar/dates"

import { HOURS, minutesToCss } from "./geometry"

/** Hairline hour lines and faint dashed half-hour lines. Static: never re-renders. */
export const HourLines = memo(function HourLines() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {HOURS.map((hour) => (
        <div
          key={hour}
          className={
            hour === 0
              ? "absolute inset-x-0"
              : "absolute inset-x-0 border-t border-border"
          }
          style={{ top: minutesToCss(hour * 60) }}
        >
          <div
            className="absolute inset-x-0 border-t border-dashed border-border/50"
            style={{ top: "calc(var(--hour) / 2)" }}
          />
        </div>
      ))}
    </div>
  )
})

/** The gutter's hour labels, centred on their line; midnight has none. */
export const HourLabels = memo(function HourLabels() {
  return (
    <div aria-hidden className="absolute inset-0">
      {HOURS.slice(1).map((hour) => (
        <span
          key={hour}
          className="absolute right-2 -translate-y-1/2 text-[11px] leading-none text-muted-foreground tabular-nums max-md:right-1.5 md:font-mono"
          style={{ top: minutesToCss(hour * 60) }}
        >
          <span className="max-md:hidden">{formatHourLabel(hour)}</span>
          <span className="md:hidden">{formatHourLabelShort(hour)}</span>
        </span>
      ))}
    </div>
  )
})
