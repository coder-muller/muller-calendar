/*
 * Editorial landing: centred, type-led, product window below.
 *
 * Entrance timeline (marketing first run, seen once; ms from mount):
 *
 *     0  nav + eyebrow ........ Decoration: fade only, 400ms
 *     0  headline ............. Lead: fade + 12px rise, 600ms
 *    90  sub .................. Support: fade + 8px rise, 600ms
 *   150  CTAs ................. Support: fade + 6px rise, 600ms
 *   220  window ............... Support, last: fade + 16px rise + scale
 *                               0.985 -> 1, 700ms, origin top. It carries the
 *                               grid, so nothing inside rises with it.
 *   670  events + now line .... as the window settles (~450ms after it starts):
 *                               events land as a wave in reading order, gaps
 *                               shrinking 52ms -> ~26ms (8px rise, scale .96);
 *                               the now line draws in (scaleX, from the left)
 *                               together with the first event.
 *
 * Easing is EASE_OUT_STRONG throughout; only transform and opacity move.
 * Reduced motion: no movement, no delays, 150ms opacity, everything at once.
 */
import {
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconPlus,
  IconVideo,
} from "@tabler/icons-react"
import { m, useReducedMotion } from "motion/react"

import { buttonVariants } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import { RepeatGlyph } from "@/components/calendar/views/repeat-glyph"
import { LogoMark } from "@/components/logo"
import { StartButton } from "@/components/start-button"
import { calendarColorStyle } from "@/lib/calendar/colors"
import { EASE_OUT_STRONG } from "@/lib/motion"

import {
  ALL_DAY,
  CALENDARS,
  COPY,
  EVENTS,
  WEEK,
  type SampleEvent,
} from "../data"

const GUTTER = 44
const FIRST_MINUTE = WEEK.firstHour * 60
/** 08:00 to 18:00. */
const HOURS = Array.from({ length: 11 }, (_, i) => WEEK.firstHour + i)
const GRID_HOURS = HOURS.length - 1

const hours = (minutes: number) => `calc(var(--hour) * ${minutes / 60})`

function clock(minutes: number) {
  const h = String(Math.floor(minutes / 60)).padStart(2, "0")
  const mm = String(minutes % 60).padStart(2, "0")
  return `${h}:${mm}`
}

/* Events land as a wave, starting once the window has nearly settled. */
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

type Reveal = { reduce: boolean }

/** Fade + rise for the copy blocks; reduced motion is a plain 150ms fade. */
function enter({ reduce }: Reveal, delay: number, y: number, duration = 0.6) {
  return {
    initial: { opacity: 0, y: reduce ? 0 : y },
    animate: { opacity: 1, y: 0 },
    transition: {
      duration: reduce ? 0.15 : duration,
      delay: reduce ? 0 : delay,
      ease: EASE_OUT_STRONG,
    },
  }
}

const ghostLink = cn(
  buttonVariants({ variant: "ghost" }),
  "min-h-11 px-4 text-muted-foreground sm:min-h-9 [@media(hover:hover)]:hover:text-foreground"
)

function Nav({ reduce }: Reveal) {
  return (
    <m.header
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: reduce ? 0.15 : 0.4, ease: EASE_OUT_STRONG }}
      className="mx-auto flex h-16 w-full max-w-[1120px] items-center justify-between px-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]"
    >
      <a
        href="/"
        className="-ml-2 flex min-h-11 items-center gap-2 rounded-md px-2 text-[15px] font-semibold tracking-tight transition-transform duration-150 ease-[var(--ease-out-strong)] outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97]"
      >
        <LogoMark className="size-[22px]" />
        {COPY.brand}
      </a>
      <nav className="flex items-center gap-1">
        <a href="/sign-in" className={ghostLink}>
          {COPY.secondary}
        </a>
        <a
          href="/sign-in"
          className={cn(
            buttonVariants({ size: "sm" }),
            "min-h-11 px-3.5 sm:min-h-8"
          )}
        >
          {COPY.cta}
        </a>
      </nav>
    </m.header>
  )
}

/* ---------------------------------- window --------------------------------- */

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
          {clock(event.start)} - {clock(event.start + event.minutes)}
        </span>
      )}
    </m.div>
  )
}

function NowLine({ reduce }: Reveal) {
  const delay = reduce ? 0 : WAVE_DELAYS[0]!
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

function WeekGrid({ reduce }: Reveal) {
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

function AppWindow({ reduce }: Reveal) {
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

/* ----------------------------------- page ---------------------------------- */

export function EditorialVariant() {
  const reduce = useReducedMotion() ?? false
  const r = { reduce }

  return (
    <div className="min-h-dvh overflow-x-clip bg-background text-foreground">
      <Nav {...r} />
      <main className="px-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(4rem,env(safe-area-inset-bottom))]">
        <section className="mx-auto flex max-w-[1080px] flex-col items-center pt-14 text-center sm:pt-20">
          <m.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{
              duration: reduce ? 0.15 : 0.4,
              ease: EASE_OUT_STRONG,
            }}
            className="mb-6 inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-[13px] text-muted-foreground"
          >
            <span aria-hidden className="size-1.5 rounded-full bg-foreground" />
            Agenda compartilhada para equipes
          </m.p>
          <m.h1
            {...enter(r, 0, 12)}
            className="font-display text-[clamp(2.75rem,7.2vw,4.5rem)] leading-[1.03] font-semibold tracking-[-0.03em] text-balance"
          >
            {COPY.headline}
          </m.h1>
          <m.p
            {...enter(r, 0.09, 8)}
            className="mt-5 max-w-[35rem] text-[17px] leading-relaxed text-pretty text-muted-foreground sm:text-lg"
          >
            {COPY.sub}
          </m.p>
          <m.div
            {...enter(r, 0.15, 6)}
            className="mt-9 flex flex-wrap items-center justify-center gap-2"
          >
            <StartButton className="min-h-11" />
            <a href="/sign-in" className={ghostLink}>
              {COPY.secondary} <span aria-hidden>→</span>
            </a>
          </m.div>
        </section>

        <AppWindow {...r} />

        <m.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{
            duration: reduce ? 0.15 : 0.5,
            delay: reduce ? 0 : 1.1,
            ease: EASE_OUT_STRONG,
          }}
          className="mx-auto mt-10 max-w-[30rem] text-center text-sm text-balance text-muted-foreground"
        >
          Feito para escritórios, clínicas e equipes que vivem de agenda.
        </m.p>
      </main>
    </div>
  )
}
