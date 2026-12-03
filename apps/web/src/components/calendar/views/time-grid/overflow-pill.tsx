import { memo } from "react"

import { formatDayLong } from "@/lib/calendar/dates"
import type { DayOverflow } from "@/lib/calendar/layout"

import { OVERFLOW_STRIP } from "./event-card"
import { minutesToCss } from "./geometry"

/**
 * "+N" for the events a crowded cluster of a narrow column could not show.
 * It sits in the strip the cluster keeps free on its right, at the cluster's
 * height, and opens the day, where the column is wide enough for all of them.
 */
export const OverflowPill = memo(function OverflowPill({
  day,
  overflow,
  onOpenDay,
}: {
  day: Date
  overflow: DayOverflow
  onOpenDay: (day: Date) => void
}) {
  return (
    <button
      type="button"
      data-overflow
      aria-label={`Mais ${overflow.count} ${overflow.count === 1 ? "evento" : "eventos"} neste horário, abrir ${formatDayLong(day)}`}
      onClick={() => onOpenDay(day)}
      className="group absolute z-10 flex items-start justify-center rounded-md pt-px outline-none select-none focus-visible:ring-2 focus-visible:ring-ring"
      style={{
        top: `calc(${minutesToCss(overflow.top)} + 1px)`,
        height: `calc(${minutesToCss(overflow.height)} - 2px)`,
        right: 1,
        width: `calc(${OVERFLOW_STRIP * 100}% - 1px)`,
      }}
    >
      <span className="rounded-full bg-muted px-[3px] font-mono text-[10px] leading-4 font-medium text-muted-foreground tabular-nums transition-[background-color,color,transform] duration-150 ease-[var(--ease-out-strong)] group-hover:bg-foreground group-hover:text-primary-foreground group-active:scale-[0.92]">
        +{overflow.count}
      </span>
    </button>
  )
})
