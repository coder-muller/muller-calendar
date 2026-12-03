import { memo } from "react"

import { cn } from "@workspace/ui/lib/utils"

import {
  formatDayLong,
  formatWeekdayShort,
  isWeekend,
  timeZoneLabel,
  toDateKey,
} from "@/lib/calendar/dates"

/**
 * Gutter cell with the time zone, then one cell per day: weekday, then the
 * day number, which is an ink-filled circle with a 2px underline on today.
 * With several days a cell opens that day. Seven columns on a narrow screen
 * shrink the weekday to its first letter; the phone's three days keep "QUI".
 * The time zone is a desktop label: on a phone the gutter has no room.
 */
export const TimeGridHeader = memo(function TimeGridHeader({
  days,
  todayKey,
  onOpenDay,
}: {
  days: Date[]
  todayKey: string
  onOpenDay: (day: Date) => void
}) {
  const interactive = days.length > 1
  const compact = days.length > 3

  return (
    <div
      className="grid"
      style={{
        gridTemplateColumns: `var(--gutter) repeat(${days.length}, minmax(0, 1fr))`,
      }}
    >
      <div className="flex items-end justify-end pr-1.5 pb-2 font-mono text-[11px] leading-none text-muted-foreground tabular-nums max-md:hidden">
        {timeZoneLabel(days[0] ?? new Date())}
      </div>
      <div aria-hidden className="md:hidden" />
      {days.map((day) => {
        const today = toDateKey(day) === todayKey
        const muted = isWeekend(day) && !today
        const weekday = formatWeekdayShort(day)

        const content = (
          <>
            <span
              className={cn(
                "text-[11px] leading-none font-medium tracking-wide",
                today ? "text-foreground" : "text-muted-foreground"
              )}
            >
              {compact ? (
                <>
                  <span className="max-md:hidden">{weekday}</span>
                  <span className="md:hidden">{weekday.charAt(0)}</span>
                </>
              ) : (
                weekday
              )}
            </span>
            <span
              className={cn(
                "grid size-7 place-items-center rounded-full font-mono text-sm leading-none tabular-nums transition-colors duration-150 max-md:size-6 max-md:text-[13px]",
                today && "bg-primary text-primary-foreground",
                muted && "text-muted-foreground"
              )}
            >
              {day.getDate()}
            </span>
            {today && (
              <span
                aria-hidden
                className="absolute inset-x-0 bottom-0 h-0.5 bg-primary"
              />
            )}
          </>
        )

        const className =
          "relative flex h-11 flex-col items-center justify-center gap-0.5 border-l border-border md:h-12 md:flex-row md:gap-2"

        if (!interactive) {
          return (
            <div
              key={day.getTime()}
              aria-current={today ? "date" : undefined}
              className={className}
            >
              {content}
            </div>
          )
        }

        return (
          <button
            key={day.getTime()}
            type="button"
            aria-current={today ? "date" : undefined}
            aria-label={`Abrir ${formatDayLong(day)}`}
            onClick={() => onOpenDay(day)}
            className={cn(
              className,
              "transition-[background-color,transform] duration-150 ease-[var(--ease-out-strong)] outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset active:bg-muted"
            )}
          >
            {content}
          </button>
        )
      })}
    </div>
  )
})
