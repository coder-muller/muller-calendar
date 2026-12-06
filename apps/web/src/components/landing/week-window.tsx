/*
 * The app window under the hero: a coded mockup of the week view, drawn with
 * the real calendar colors so it never goes stale like a screenshot would.
 *
 * Its entrance is part of the hero timeline (see landing-hero.tsx): the window
 * carries the grid, so nothing inside rises with it; events then land as a
 * wave in reading order and the now line draws in with the first one.
 */
import {
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconPlus,
  IconVideo,
} from "@tabler/icons-react"
import { m } from "motion/react"

import { cn } from "@workspace/ui/lib/utils"

import { RepeatGlyph } from "@/components/calendar/views/repeat-glyph"
import { calendarColorStyle } from "@/lib/calendar/colors"
import { EASE_OUT_STRONG } from "@/lib/motion"

import {
  ALL_DAY,
  CALENDARS,
  EVENTS,
  WEEK,
  type SampleEvent,
} from "./sample-week"

const GUTTER = 44
const FIRST_MINUTE = WEEK.firstHour * 60
/** 08:00 to 18:00. */
const HOURS = Array.from({ length: 11 }, (_, i) => WEEK.firstHour + i)
const GRID_HOURS = HOURS.length - 1

/** A span of minutes as a length, scaled by the grid's `--hour` height. */
const hours = (minutes: number) => `calc(var(--hour) * ${minutes / 60})`

function clock(minutes: number) {
  const h = String(Math.floor(minutes / 60)).padStart(2, "0")
  const mm = String(minutes % 60).padStart(2, "0")
  return `${h}:${mm}`
}

/** Events land as a wave, starting once the window has nearly settled. */
const WAVE_START = 0.67
const FIRST_GAP = 0.052
const GAP_DECAY = 0.89
const WAVE_DELAYS: readonly number[] = (() => {
  const delays: number[] = []
  let next = WAVE_START
  for (let i = 0; i < EVENTS.length; i += 1) {
    delays.push(next)
    next += FIRST_GAP * GAP_DECAY ** i
  }
  return delays
})()

function EventBlock({
  event,
  index,
  reduce,
}: {
  event: SampleEvent
  index: number
  reduce: boolean
}) {
  const style = calendarColorStyle(event.color)
  const titleOnly = event.minutes < 55
  const twoLines = event.minutes >= 75
  const rise = 8 - 3 * (index / (EVENTS.length - 1))

  return (
    <m.div
      initial={{ opacity: 0, scale: reduce ? 1 : 0.96, y: reduce ? 0 : rise }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{
        duration: reduce ? 0.15 : 0.4,
        delay: reduce ? 0 : (WAVE_DELAYS[index] ?? 0),
        ease: EASE_OUT_STRONG,
      }}
      style={{
        top: hours(event.start - FIRST_MINUTE),
        height: `calc(${hours(event.minutes)} - 2px)`,
        transformOrigin: "top left",
      }}
      className={cn(
        "absolute inset-x-[2px] mt-px flex flex-col overflow-hidden rounded-md border-l-[3px] bg-card px-1.5 max-sm:px-1",
        titleOnly ? "justify-center" : "py-1",
        style.accent
      )}
    >
      <span
        aria-hidden
        className={cn("absolute inset-0 rounded-[inherit]", style.soft)}
      />
      <span className="relative flex min-w-0 items-start gap-1 text-[11px] leading-tight font-semibold sm:text-xs">
        <span
          className={cn(
            "min-w-0 flex-1 hyphens-auto",
            twoLines ? "line-clamp-2" : "truncate"
          )}
        >
          {event.title}
        </span>
        {event.minutes >= 55 && (event.meeting || event.repeats) && (
          <span className="mt-px flex shrink-0 items-center gap-0.5 text-muted-foreground max-sm:hidden">
            {event.meeting && <IconVideo className="size-3" />}
            {event.repeats && <RepeatGlyph />}
          </span>
        )}
      </span>
      {!titleOnly && (
        <span className="relative truncate font-mono text-[10px] leading-tight text-muted-foreground tabular-nums sm:text-[11px]">
          {clock(event.start)}
          <span className="max-sm:hidden">
            {" - "}
            {clock(event.start + event.minutes)}
          </span>
        </span>
      )}
    </m.div>
  )
}

function NowLine({ reduce }: { reduce: boolean }) {
  const delay = reduce ? 0 : WAVE_DELAYS[0]
  const nowTop = hours(WEEK.now - FIRST_MINUTE)
  const colWidth = `calc((100% - ${GUTTER}px) / var(--cols))`

  return (
    <div
      className="pointer-events-none absolute inset-x-0 z-20 h-0"
      style={{ top: nowTop }}
    >
      <m.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.15, delay, ease: EASE_OUT_STRONG }}
      >
        <span
          className="absolute left-0 -translate-y-1/2 pr-1 text-right"
          style={{ width: GUTTER }}
        >
          <span className="rounded-md bg-calendar-now px-1 py-px font-mono text-[10px] leading-4 text-primary-foreground tabular-nums sm:text-[11px]">
            {clock(WEEK.now)}
          </span>
        </span>
        <span
          className="absolute right-0 -translate-y-1/2 border-t border-dashed border-calendar-now/50"
          style={{ left: GUTTER }}
        />
      </m.div>
      <m.div
        initial={{ scaleX: reduce ? 1 : 0, opacity: reduce ? 0 : 1 }}
        animate={{ scaleX: 1, opacity: 1 }}
        transition={{
          duration: reduce ? 0.15 : 0.5,
          delay,
          ease: EASE_OUT_STRONG,
        }}
        style={{
          left: `calc(${GUTTER}px + ${colWidth} * ${WEEK.today})`,
          width: colWidth,
          transformOrigin: "left center",
        }}
        className="absolute h-0.5 -translate-y-1/2 rounded-full bg-calendar-now"
      >
        <span className="absolute top-1/2 -left-1 size-2.5 -translate-y-1/2 rounded-full bg-calendar-now" />
      </m.div>
    </div>
  )
}

function Sidebar() {
  return (
    <aside className="hidden w-[172px] shrink-0 flex-col gap-4 border-r border-border p-3 sm:flex md:w-[196px]">
      <div className="flex h-8 items-center gap-2 rounded-md bg-muted px-2 text-xs font-medium">
        <IconPlus className="size-3.5" />
        Novo calendário
      </div>
      <div className="flex flex-col gap-0.5">
        <span className="px-2 pb-1 text-[11px] text-muted-foreground">
          Calendários
        </span>
        {CALENDARS.map((calendar) => {
          const style = calendarColorStyle(calendar.color)
          return (
            <div
              key={calendar.name}
              className="flex h-8 items-center gap-2.5 px-2 text-[13px]"
            >
              <span
                className={cn(
                  "grid size-4 place-items-center rounded-[5px] text-[oklch(0.205_0_0)]",
                  style.dot
                )}
              >
                <IconCheck className="size-3" stroke={3} />
              </span>
              {calendar.name}
            </div>
          )
        })}
      </div>
    </aside>
  )
}

function TopBar() {
  return (
    <div className="flex h-12 items-center gap-3 border-b border-border px-3 sm:h-14 sm:px-4">
      <span className="grid size-6 shrink-0 place-items-center rounded-md bg-foreground text-[10px] font-semibold text-background">
        AC
      </span>
      <span className="min-w-0 truncate text-[13px] font-semibold">
        Almeida &amp; Costa Advogados
      </span>
      <span className="ml-auto flex items-center gap-2">
        <span className="hidden items-center gap-1 text-muted-foreground md:flex">
          <IconChevronLeft className="size-4" />
          <IconChevronRight className="size-4" />
        </span>
        <span className="flex h-8 items-center rounded-md border border-border px-2.5 text-xs font-medium">
          Hoje
        </span>
        <span className="hidden h-8 items-center gap-0.5 rounded-md bg-muted p-0.5 text-xs font-medium text-muted-foreground sm:flex">
          <span className="px-2.5">Dia</span>
          <span className="rounded-[7px] bg-foreground px-2.5 py-1.5 text-background">
            Semana
          </span>
          <span className="px-2.5">Mês</span>
        </span>
        <span className="flex h-8 items-center rounded-md bg-muted px-2.5 text-xs font-medium sm:hidden">
          Semana
        </span>
      </span>
    </div>
  )
}

function WeekGrid({ reduce }: { reduce: boolean }) {
  return (
    <div className="min-w-0 flex-1 [--cols:3] sm:[--cols:5]">
      {/* Header: gutter + one cell per day, today in an ink circle. */}
      <div
        className="grid border-b border-border"
        style={{
          gridTemplateColumns: `${GUTTER}px repeat(var(--cols), minmax(0, 1fr))`,
        }}
      >
        <div className="flex items-end justify-end pr-1.5 pb-2 font-mono text-[10px] leading-none text-muted-foreground tabular-nums max-sm:hidden">
          GMT-3
        </div>
        <div className="sm:hidden" />
        {WEEK.days.map((day, index) => {
          const today = index === WEEK.today
          return (
            <div
              key={day.date}
              className={cn(
                "relative flex h-11 flex-col items-center justify-center gap-0.5 border-l border-border sm:h-12 sm:flex-row sm:gap-2",
                index > 2 && "max-sm:hidden"
              )}
            >
              <span
                className={cn(
                  "text-[11px] leading-none font-medium tracking-wide",
                  today ? "text-foreground" : "text-muted-foreground"
                )}
              >
                {day.short}
              </span>
              <span
                className={cn(
                  "grid size-6 place-items-center rounded-full font-mono text-[13px] leading-none tabular-nums sm:size-7 sm:text-sm",
                  today && "bg-primary text-primary-foreground"
                )}
              >
                {day.date}
              </span>
              {today && (
                <span
                  aria-hidden
                  className="absolute inset-x-0 bottom-0 h-0.5 bg-primary"
                />
              )}
            </div>
          )
        })}
      </div>

      {/* All-day strip. */}
      <div
        className="grid border-b border-border"
        style={{
          gridTemplateColumns: `${GUTTER}px repeat(var(--cols), minmax(0, 1fr))`,
        }}
      >
        <div />
        {WEEK.days.map((day, index) => {
          const item = ALL_DAY.find((entry) => entry.day === index)
          const style = item ? calendarColorStyle(item.color) : null
          return (
            <div
              key={day.date}
              className={cn(
                "h-7 border-l border-border py-[3px]",
                index > 2 && "max-sm:hidden"
              )}
            >
              {item && style && (
                <div
                  className={cn(
                    "relative mx-[2px] flex h-full items-center overflow-hidden rounded-md border-l-[3px] bg-card px-1.5",
                    style.accent
                  )}
                >
                  <span
                    aria-hidden
                    className={cn("absolute inset-0", style.soft)}
                  />
                  <span className="relative truncate text-[11px] leading-none font-semibold">
                    {item.title}
                  </span>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Time grid. */}
      <div
        className="relative [--hour:54px] sm:[--hour:56px]"
        style={{ height: hours(GRID_HOURS * 60) }}
      >
        {HOURS.map((hour, row) => (
          <div
            key={hour}
            className={cn(
              "absolute inset-x-0",
              row > 0 && "border-t border-border"
            )}
            style={{ top: hours(row * 60) }}
          >
            {row > 0 && (
              <span
                className="absolute left-0 -translate-y-1/2 pr-1.5 text-right font-mono text-[10px] leading-none text-muted-foreground tabular-nums sm:text-[11px]"
                style={{ width: GUTTER }}
              >
                {String(hour).padStart(2, "0")}:00
              </span>
            )}
            {row < GRID_HOURS && (
              <span
                className="absolute right-0 border-t border-dashed border-border/50"
                style={{ left: GUTTER, top: "calc(var(--hour) / 2)" }}
              />
            )}
          </div>
        ))}
        <div
          className="absolute inset-y-0 right-0 grid"
          style={{
            left: GUTTER,
            gridTemplateColumns: "repeat(var(--cols), minmax(0, 1fr))",
          }}
        >
          {WEEK.days.map((day, dayIndex) => (
            <div
              key={day.date}
              className={cn(
                "relative border-l border-border",
                dayIndex > 2 && "max-sm:hidden"
              )}
            >
              {EVENTS.map((event, index) =>
                event.day === dayIndex ? (
                  <EventBlock
                    key={event.title}
                    event={event}
                    index={index}
                    reduce={reduce}
                  />
                ) : null
              )}
            </div>
          ))}
        </div>
        <NowLine reduce={reduce} />
      </div>
    </div>
  )
}

/**
 * Decorative: hidden from assistive tech and inert, so its fake controls
 * never take focus or clicks.
 */
export function WeekWindow({ reduce }: { reduce: boolean }) {
  return (
    <m.div
      aria-hidden
      inert
      initial={{ opacity: 0, y: reduce ? 0 : 16, scale: reduce ? 1 : 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{
        duration: reduce ? 0.15 : 0.7,
        delay: reduce ? 0 : 0.22,
        ease: EASE_OUT_STRONG,
      }}
      style={{ transformOrigin: "top center" }}
      className="pointer-events-none mx-auto mt-14 w-full max-w-[1080px] select-none sm:mt-20"
    >
      <div className="max-h-[540px] overflow-hidden rounded-[14px] border border-border bg-card [mask-image:linear-gradient(to_bottom,#000_52%,transparent_100%)] text-card-foreground shadow-[0_1px_2px_rgb(0_0_0/0.04),0_8px_24px_-8px_rgb(0_0_0/0.08),0_32px_64px_-24px_rgb(0_0_0/0.14)] sm:max-h-[620px]">
        <TopBar />
        <div className="flex">
          <Sidebar />
          <WeekGrid reduce={reduce} />
        </div>
      </div>
    </m.div>
  )
}
