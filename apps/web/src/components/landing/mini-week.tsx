/*
 * A small, read-only week for the section demos: the same events as the hero,
 * at a third of the size. Events can be dimmed, locked or taken out without
 * moving anything else: each one fades and shrinks in place with a CSS
 * transition (220ms), so a quick change of mind retargets mid-flight.
 */
import { IconLock } from "@tabler/icons-react"

import { cn } from "@workspace/ui/lib/utils"

import { calendarColorStyle } from "@/lib/calendar/colors"

import { WEEK, calendarById, layoutDay, type SampleEvent } from "./sample-week"

export type EventLook = "normal" | "locked" | "hidden"

const FIRST_MINUTE = WEEK.firstHour * 60
const GRID_MINUTES = (WEEK.lastHour - WEEK.firstHour) * 60
const LABELS = [10, 12, 14, 16]

const pct = (minutes: number) => `${(minutes / GRID_MINUTES) * 100}%`

export function MiniWeek({
  events,
  look,
  highlight,
  pulse,
  className,
}: {
  events: readonly SampleEvent[]
  look?: (event: SampleEvent) => EventLook
  /** The followed event: drawn with an ink ring. */
  highlight?: string
  /** Bumped to replay the ring's pulse on the highlighted event. */
  pulse?: number
  className?: string
}) {
  return (
    <div
      aria-hidden
      className={cn("flex min-w-0 flex-col select-none", className)}
    >
      <div className="grid grid-cols-[28px_repeat(5,minmax(0,1fr))] pb-2">
        <span />
        {WEEK.days.map((day, index) => (
          <span
            key={day.date}
            className={cn(
              "flex items-baseline justify-center gap-1 text-[11px] leading-none",
              index === WEEK.today ? "text-foreground" : "text-muted-foreground"
            )}
          >
            {day.short}
            <span className="font-mono tabular-nums">{day.date}</span>
          </span>
        ))}
      </div>
      <div className="relative grid min-h-0 flex-1 grid-cols-[28px_repeat(5,minmax(0,1fr))]">
        <div className="relative">
          {LABELS.map((hour) => (
            <span
              key={hour}
              className="absolute right-1.5 -translate-y-1/2 font-mono text-[9px] leading-none text-muted-foreground/80 tabular-nums"
              style={{ top: pct(hour * 60 - FIRST_MINUTE) }}
            >
              {hour}h
            </span>
          ))}
        </div>
        {WEEK.days.map((day, dayIndex) => {
          const today = events.filter((event) => event.day === dayIndex)
          const lanes = layoutDay(today)
          return (
            <div key={day.date} className="relative border-l border-border/80">
              {LABELS.map((hour) => (
                <span
                  key={hour}
                  className="absolute inset-x-0 border-t border-dashed border-border/60"
                  style={{ top: pct(hour * 60 - FIRST_MINUTE) }}
                />
              ))}
              {today.map((event) => {
                const state = look?.(event) ?? "normal"
                const place = lanes.get(event.id) ?? { lane: 0, lanes: 1 }
                const width = 100 / place.lanes
                const color = calendarColorStyle(
                  calendarById(event.calendar).color
                )
                const followed = event.id === highlight
                return (
                  <div
                    key={event.id}
                    style={{
                      top: pct(event.start - FIRST_MINUTE),
                      height: `calc(${pct(event.minutes)} - 2px)`,
                      left: `calc(${place.lane * width}% + 2px)`,
                      width: `calc(${width}% - 4px)`,
                    }}
                    className={cn(
                      "absolute mt-px overflow-hidden rounded-[5px] border-l-2 bg-card px-1 pt-0.5 transition-[opacity,scale,box-shadow] duration-[220ms] ease-[var(--ease-out-strong)] motion-reduce:transition-[opacity]",
                      color.accent,
                      state === "hidden" && "scale-[0.94] opacity-0",
                      followed &&
                        state !== "hidden" &&
                        "z-10 shadow-[0_0_0_1.5px_var(--foreground)]"
                    )}
                  >
                    <span
                      className={cn(
                        "absolute inset-0 transition-[background-color] duration-200",
                        color.soft
                      )}
                    />
                    {followed && pulse ? (
                      <span
                        key={pulse}
                        className="absolute inset-0 animate-flash-out bg-foreground/15"
                      />
                    ) : null}
                    <span className="relative flex min-w-0 items-start gap-0.5">
                      <span className="min-w-0 flex-1 truncate text-[10px] leading-tight font-semibold max-sm:text-[9px]">
                        {event.title}
                      </span>
                      <IconLock
                        className={cn(
                          "mt-px size-2.5 shrink-0 text-muted-foreground transition-opacity duration-200",
                          state === "locked" ? "opacity-100" : "opacity-0"
                        )}
                      />
                    </span>
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
    </div>
  )
}
