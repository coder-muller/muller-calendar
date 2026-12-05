import { AnimatePresence, m, useReducedMotion } from "motion/react"
import type { CalendarColor } from "api/calendar-shared"
import { HOLIDAYS_CALENDAR_COLOR } from "api/holidays"
import type { EventPalette } from "api/spaces-shared"

import { cn } from "@workspace/ui/lib/utils"

import { calendarColorStyle } from "@/lib/calendar/colors"
import { EASE_OUT_STRONG } from "@/lib/motion"

/** Geometry of the demo week, in px. The component's height never changes. */
const HEADER = 28
const ALL_DAY = 22
const HOUR = 36
const FIRST_HOUR = 9
const HOURS = 5
/** With the all-day strip open, the grid's last 22px are simply cut off. */
const TOTAL_HEIGHT = HEADER + HOUR * HOURS

const DAYS = ["seg", "ter", "qua", "qui", "sex"] as const
/** Wednesday carries the "now" line, like today's column in the real grid. */
const TODAY = 2
/** 11:40: crosses Wednesday's design review. */
const NOW_MINUTES = 11 * 60 + 40

type DemoEvent = {
  title: string
  day: number
  /** Minutes after midnight. */
  start: number
  minutes: number
  color: CalendarColor
}

const at = (hour: number, minute = 0) => hour * 60 + minute

/** Reading order (by day, then time): the entrance wave follows it. */
const EVENTS: readonly DemoEvent[] = [
  { title: "Daily", day: 0, start: at(9), minutes: 30, color: "blue" },
  { title: "Planejamento", day: 0, start: at(10), minutes: 90, color: "lilac" },
  {
    title: "1:1 com Ana",
    day: 1,
    start: at(9, 30),
    minutes: 60,
    color: "teal",
  },
  { title: "Almoço", day: 1, start: at(12), minutes: 60, color: "amber" },
  {
    title: "Revisão de design",
    day: 2,
    start: at(10, 30),
    minutes: 90,
    color: "rose",
  },
  { title: "Academia", day: 3, start: at(9), minutes: 60, color: "orange" },
  { title: "Retro", day: 3, start: at(11), minutes: 60, color: "green" },
  { title: "Entrega", day: 4, start: at(10), minutes: 60, color: "stone" },
]

/** The all-day holiday sits on Thursday. */
const HOLIDAY_DAY = 3

/*
 * The entrance wave: events land in reading order, each overlapping the one
 * before it. Gaps shrink from ~52ms to ~26ms (a wave, not a metronome), so
 * the last event starts ~264ms in and the wave is over in ~650ms.
 */
const WAVE_DELAY = 0.15
const WAVE_DURATION = 0.38
const FIRST_GAP = 0.052
const GAP_DECAY = 0.89

const WAVE_DELAYS: readonly number[] = (() => {
  const delays: number[] = []
  let next = WAVE_DELAY
  for (let index = 0; index < EVENTS.length; index += 1) {
    delays.push(next)
    next += FIRST_GAP * GAP_DECAY ** index
  }
  return delays
})()

/** The lead rises the most, the rest a little less. */
const waveRise = (index: number) => 6 - 2 * (index / (EVENTS.length - 1))

/** Colour moves with the switch: same curve as the rest, one beat for all. */
const COLOR_TRANSITION =
  "transition-[background-color,border-color] duration-[240ms] ease-[var(--ease-out-strong)] motion-reduce:duration-150"

function formatClock(minutes: number): string {
  const hour = Math.floor(minutes / 60)
  const minute = String(minutes % 60).padStart(2, "0")
  return `${String(hour).padStart(2, "0")}:${minute}`
}

const columnBox = (day: number) => ({
  left: `calc(${day * 20}% + 1px)`,
  width: "calc(20% - 2px)",
})

function EventBlock({
  event,
  index,
  entrance,
  reduce,
}: {
  event: DemoEvent
  index: number
  entrance: boolean
  reduce: boolean
}) {
  const style = calendarColorStyle(event.color)
  const height = (event.minutes / 60) * HOUR - 2
  const top = ((event.start - FIRST_HOUR * 60) / 60) * HOUR + 1

  return (
    <m.div
      initial={
        entrance
          ? {
              opacity: 0,
              scale: reduce ? 1 : 0.96,
              y: reduce ? 0 : waveRise(index),
            }
          : false
      }
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={
        entrance
          ? {
              duration: reduce ? 0.15 : WAVE_DURATION,
              delay: reduce ? 0 : (WAVE_DELAYS[index] ?? 0),
              ease: EASE_OUT_STRONG,
            }
          : { duration: 0 }
      }
      style={{
        top,
        height,
        transformOrigin: "top left",
        ...columnBox(event.day),
      }}
      className={cn(
        "absolute flex flex-col overflow-hidden rounded-md border-l-[3px] bg-card px-1.5",
        // A half-hour block is one line tall: centre it instead of padding.
        event.minutes < 60 ? "justify-center" : "py-[3px]",
        COLOR_TRANSITION,
        style.accent
      )}
    >
      <span
        className={cn(
          "absolute inset-0 rounded-[inherit]",
          COLOR_TRANSITION,
          style.soft
        )}
      />
      <span className="relative truncate text-[11px] leading-tight font-semibold">
        {event.title}
      </span>
      {event.minutes >= 60 ? (
        <span className="relative hidden truncate font-mono text-[10px] leading-tight text-muted-foreground tabular-nums @md:block">
          {formatClock(event.start)}
        </span>
      ) : null}
    </m.div>
  )
}

function HolidayBar({ reduce }: { reduce: boolean }) {
  const style = calendarColorStyle(HOLIDAYS_CALENDAR_COLOR)

  return (
    <m.div
      // Strip height and bar fade are one motion; under reduced motion only
      // the opacity moves and the strip is simply there.
      initial={{ height: reduce ? ALL_DAY : 0, opacity: 0 }}
      animate={{ height: ALL_DAY, opacity: 1 }}
      exit={{ height: reduce ? ALL_DAY : 0, opacity: 0 }}
      transition={{ duration: reduce ? 0.15 : 0.22, ease: EASE_OUT_STRONG }}
      className="flex shrink-0 overflow-hidden border-b"
    >
      <div className="w-9 shrink-0" />
      <div className="relative flex-1">
        <div
          style={{ ...columnBox(HOLIDAY_DAY), top: 2, bottom: 3 }}
          className={cn(
            "absolute flex items-center overflow-hidden rounded-md border-l-[3px] bg-card px-1.5",
            COLOR_TRANSITION,
            style.accent
          )}
        >
          <span
            className={cn(
              "absolute inset-0 rounded-[inherit]",
              COLOR_TRANSITION,
              style.soft
            )}
          />
          <span className="relative truncate text-[11px] leading-tight font-semibold">
            Natal
          </span>
        </div>
      </div>
    </m.div>
  )
}

/**
 * A small, fixed demo week that shows how the space's event colours look.
 * Purely decorative: the picture is `aria-hidden` and inert, with a hidden
 * sentence for screen readers.
 *
 * - `palette` sets `data-event-palette` on its own root, so it previews
 *   before (or apart from) the app-wide attribute.
 * - `holidays` adds an all-day holiday bar; the strip's height and the bar's
 *   fade animate as one (220ms). The component's height never changes, so
 *   nothing below it moves.
 * - `entrance` lands the events as a one-time wave on mount. Needs a
 *   `LazyMotion` ancestor, like every `m.*` here.
 */
export function PaletteWeekPreview({
  palette,
  holidays = false,
  entrance = false,
  className,
}: {
  palette: EventPalette
  holidays?: boolean
  entrance?: boolean
  className?: string
}) {
  const reduce = useReducedMotion() ?? false

  return (
    <div data-event-palette={palette} className={cn("@container", className)}>
      <p className="sr-only">
        {palette === "vivid"
          ? "Prévia de uma semana com eventos em cores vivas."
          : "Prévia de uma semana com eventos em cores suaves."}
      </p>
      <div
        aria-hidden
        inert
        style={{ height: TOTAL_HEIGHT }}
        className="pointer-events-none flex flex-col overflow-hidden rounded-lg border bg-card text-card-foreground shadow-xs select-none"
      >
        <div
          style={{ height: HEADER }}
          className="flex shrink-0 items-center border-b"
        >
          <div className="w-9 shrink-0" />
          {DAYS.map((day, index) => (
            <span
              key={day}
              className={cn(
                "flex-1 text-center text-[11px] leading-none",
                index === TODAY
                  ? "font-semibold text-foreground"
                  : "text-muted-foreground"
              )}
            >
              {day}
            </span>
          ))}
        </div>

        <AnimatePresence initial={false}>
          {holidays ? <HolidayBar key="all-day" reduce={reduce} /> : null}
        </AnimatePresence>

        <div className="relative min-h-0 flex-1 overflow-hidden">
          <div style={{ height: HOUR * HOURS }} className="relative">
            {Array.from({ length: HOURS }, (_, row) => (
              <div
                key={row}
                style={{ top: row * HOUR }}
                className="absolute inset-x-0 h-px bg-border"
              >
                <span className="absolute top-1 left-0 w-9 pr-1.5 text-right font-mono text-[10px] leading-none text-muted-foreground tabular-nums">
                  {FIRST_HOUR + row}h
                </span>
              </div>
            ))}
            <div className="absolute inset-y-0 right-0 left-9">
              {DAYS.slice(1).map((day, index) => (
                <div
                  key={day}
                  style={{ left: `${(index + 1) * 20}%` }}
                  className="absolute inset-y-0 w-px bg-border/70"
                />
              ))}
              {EVENTS.map((event, index) => (
                <EventBlock
                  key={event.title}
                  event={event}
                  index={index}
                  entrance={entrance}
                  reduce={reduce}
                />
              ))}
              <div
                style={{
                  top: ((NOW_MINUTES - FIRST_HOUR * 60) / 60) * HOUR,
                  ...columnBox(TODAY),
                }}
                className="absolute z-10 h-0.5 -translate-y-1/2 rounded-full bg-calendar-now/70"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
