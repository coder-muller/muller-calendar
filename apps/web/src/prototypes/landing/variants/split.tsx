import {
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconPlus,
  IconRepeat,
  IconSearch,
  IconVideo,
} from "@tabler/icons-react"
import { m, useReducedMotion } from "motion/react"

import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import { LogoMark } from "@/components/logo"
import { StartButton } from "@/components/start-button"
import { calendarColorStyle } from "@/lib/calendar/colors"
import { EASE_OUT_STRONG } from "@/lib/motion"

import { ALL_DAY, CALENDARS, COPY, EVENTS, WEEK } from "../data"

/*
 * Timeline (marketing first-run, EASE_OUT_STRONG, transform + opacity only)
 *
 *   0ms    nav            Decoration  fade, 400ms
 *   0ms    headline       Lead        fade + 12px rise, 600ms
 *   80ms   sub            Support     fade + 8px rise, 500ms     (overlaps headline)
 *   120ms  app window     Lead 2      fade + slide 32px from the right, 700ms
 *                                     (direction = where it bleeds from; it carries its
 *                                     whole content, so nothing inside it staggers)
 *   140ms  CTAs           Support     fade + 6px rise, 500ms
 *   200ms  facts row      Decoration  fade only, 500ms
 *   720ms  now line       Secondary   draws left to right over Tuesday, 500ms
 *                                     (the dashed rest + time chip fade in with it)
 *   1150ms ring pulse     Secondary   "Reunião com Grupo Vértice" rings once, 1000ms
 *                                     (lands as the line crosses its column)
 *
 * Reduced motion: opacity only, 150ms, everything together, no delay, no
 * pulse. Nothing intercepts pointer events; everything is clickable on sight.
 */

const HOUR = 48
const FIRST = WEEK.firstHour
const GUTTER = 48

const FACTS = ["Espaços e papéis", "Busca ⌘K", "Exporta PDF, Excel e Word"]

function clock(minutes: number) {
  const h = String(Math.floor(minutes / 60)).padStart(2, "0")
  const mm = String(minutes % 60).padStart(2, "0")
  return `${h}:${mm}`
}

type Enter = { x?: number; y?: number; delay: number; duration: number }

function useEnter() {
  const reduce = useReducedMotion() ?? false
  return {
    reduce,
    enter: ({ x = 0, y = 0, delay, duration }: Enter) => ({
      initial: { opacity: 0, x: reduce ? 0 : x, y: reduce ? 0 : y },
      animate: { opacity: 1, x: 0, y: 0 },
      transition: {
        duration: reduce ? 0.15 : duration,
        delay: reduce ? 0 : delay,
        ease: EASE_OUT_STRONG,
      },
    }),
  }
}

/* ------------------------------------------------------------------ */
/* Mockup                                                              */
/* ------------------------------------------------------------------ */

const colBox = (day: number) => ({
  left: `calc(${day * 20}% + 2px)`,
  width: "calc(20% - 4px)",
})

function MiniMonth() {
  // December 2026 starts on a Tuesday; the week starts on Sunday.
  const cells = Array.from({ length: 35 }, (_, i) => {
    const d = i - 1
    if (d < 1) return { n: 30 + d, muted: true, row: Math.floor(i / 7) }
    if (d > 31) return { n: d - 31, muted: true, row: Math.floor(i / 7) }
    return { n: d, muted: false, row: Math.floor(i / 7) }
  })
  return (
    <div>
      <div className="mb-2 flex items-center justify-between px-0.5">
        <span className="text-xs font-semibold">Dezembro de 2026</span>
        <span className="flex text-muted-foreground">
          <IconChevronLeft className="size-3.5" />
          <IconChevronRight className="size-3.5" />
        </span>
      </div>
      <div className="grid grid-cols-7 text-center font-mono text-[10px] leading-[22px] tabular-nums">
        {["D", "S", "T", "Q", "Q", "S", "S"].map((l, i) => (
          <span key={i} className="font-sans text-muted-foreground">
            {l}
          </span>
        ))}
        {cells.map((c, i) => {
          const today = !c.muted && c.n === 8
          return (
            <span
              key={i}
              className={cn(
                "relative",
                c.row === 1 && "bg-muted",
                c.row === 1 && i % 7 === 0 && "rounded-l-md",
                c.row === 1 && i % 7 === 6 && "rounded-r-md",
                c.muted && "text-muted-foreground/60"
              )}
            >
              <span
                className={cn(
                  "mx-auto grid size-[22px] place-items-center rounded-full",
                  today && "bg-primary text-primary-foreground"
                )}
              >
                {c.n}
              </span>
            </span>
          )
        })}
      </div>
    </div>
  )
}

function Sidebar() {
  return (
    <aside className="hidden w-[196px] shrink-0 flex-col gap-4 border-r border-border bg-sidebar p-3 md:flex">
      <MiniMonth />
      <div className="flex h-8 items-center gap-2 rounded-md bg-muted px-2.5 text-xs font-medium">
        <IconPlus className="size-3.5" />
        Novo calendário
      </div>
      <div className="flex flex-col gap-0.5">
        <span className="mb-1 px-0.5 text-[11px] text-muted-foreground">
          Calendários
        </span>
        {CALENDARS.map((calendar) => (
          <div
            key={calendar.name}
            className="flex h-7 items-center gap-2 px-0.5 text-xs"
          >
            <span
              className={cn(
                "grid size-3.5 place-items-center rounded-[4px] text-[oklch(0.205_0_0)]",
                calendarColorStyle(calendar.color).swatch
              )}
            >
              <IconCheck className="size-2.5" stroke={3} />
            </span>
            {calendar.name}
          </div>
        ))}
      </div>
    </aside>
  )
}

function EventBlock({
  event,
  reduce,
}: {
  event: (typeof EVENTS)[number]
  reduce: boolean
}) {
  const style = calendarColorStyle(event.color)
  const height = (event.minutes / 60) * HOUR - 2
  const top = ((event.start - FIRST * 60) / 60) * HOUR + 1
  const oneLine = event.minutes < 35
  const isNext = event.title === "Reunião com Grupo Vértice"

  return (
    <div
      style={{ top, height, ...colBox(event.day) }}
      className={cn(
        "absolute flex flex-col overflow-hidden rounded-md border-l-[3px] bg-card px-1.5 py-[3px]",
        style.accent
      )}
    >
      <span
        aria-hidden
        className={cn("absolute inset-0 rounded-[inherit]", style.soft)}
      />
      <span className="relative flex min-w-0 items-start gap-1 text-xs leading-tight font-semibold">
        <span
          className={cn(
            "min-w-0 flex-1",
            event.minutes >= 55 ? "line-clamp-2" : "truncate"
          )}
        >
          {event.title}
        </span>
        {!oneLine && (event.meeting || event.repeats) && (
          <span className="mt-px flex shrink-0 text-muted-foreground">
            {event.meeting && <IconVideo className="size-3" />}
            {event.repeats && <IconRepeat className="size-3" />}
          </span>
        )}
      </span>
      <span className="relative truncate font-mono text-[11px] leading-tight text-muted-foreground tabular-nums">
        {clock(event.start)} - {clock(event.start + event.minutes)}
      </span>
      {isNext && !reduce && (
        <m.span
          aria-hidden
          initial={{ opacity: 0 }}
          animate={{ opacity: [0, 1, 0] }}
          transition={{
            duration: 1,
            delay: 1.15,
            times: [0, 0.3, 1],
            ease: EASE_OUT_STRONG,
          }}
          className={cn(
            "pointer-events-none absolute inset-0 rounded-[inherit] ring-2 ring-inset",
            style.ring
          )}
        />
      )}
    </div>
  )
}

function WeekGrid({ reduce }: { reduce: boolean }) {
  const hours = Array.from(
    { length: WEEK.lastHour - FIRST + 1 },
    (_, i) => FIRST + i
  )
  const nowTop = ((WEEK.now - FIRST * 60) / 60) * HOUR
  const lineDelay = reduce ? 0 : 0.72

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      {/* Day header */}
      <div
        className="grid shrink-0 border-b border-border"
        style={{
          gridTemplateColumns: `${GUTTER}px repeat(5, minmax(0, 1fr))`,
        }}
      >
        <div className="flex items-end justify-end pr-1.5 pb-2 font-mono text-[10px] leading-none text-muted-foreground tabular-nums">
          GMT-3
        </div>
        {WEEK.days.map((day, i) => {
          const today = i === WEEK.today
          return (
            <div
              key={day.date}
              className="relative flex h-12 items-center justify-center gap-2 border-l border-border"
            >
              <span
                className={cn(
                  "text-[11px] leading-none font-medium tracking-wide uppercase",
                  today ? "text-foreground" : "text-muted-foreground"
                )}
              >
                {day.short}
              </span>
              <span
                className={cn(
                  "grid size-7 place-items-center rounded-full font-mono text-sm leading-none tabular-nums",
                  today && "bg-primary text-primary-foreground"
                )}
              >
                {day.date}
              </span>
              {today && (
                <span className="absolute inset-x-0 bottom-0 h-0.5 bg-primary" />
              )}
            </div>
          )
        })}
      </div>

      {/* All-day strip */}
      <div className="relative h-[30px] shrink-0 border-b border-border">
        <div className="absolute inset-y-0 right-0" style={{ left: GUTTER }}>
          {ALL_DAY.map((item) => {
            const style = calendarColorStyle(item.color)
            return (
              <div
                key={item.title}
                style={{ top: 3, bottom: 3, ...colBox(item.day) }}
                className={cn(
                  "absolute flex items-center overflow-hidden rounded-md border-l-[3px] bg-card px-1.5",
                  style.accent
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "absolute inset-0 rounded-[inherit]",
                    style.soft
                  )}
                />
                <span className="relative truncate text-[11px] leading-tight font-semibold">
                  {item.title}
                </span>
              </div>
            )
          })}
        </div>
      </div>

      {/* Time grid */}
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <div className="relative" style={{ height: HOUR * hours.length }}>
          {hours.map((hour, row) => (
            <div
              key={hour}
              style={{ top: row * HOUR }}
              className="absolute inset-x-0 h-px bg-border/70"
            >
              {row > 0 && (
                <span
                  style={{ width: GUTTER }}
                  className="absolute -top-[7px] left-0 pr-1.5 text-right font-mono text-[10px] leading-none text-muted-foreground tabular-nums"
                >
                  {String(hour).padStart(2, "0")}:00
                </span>
              )}
            </div>
          ))}
          <div className="absolute inset-y-0 right-0" style={{ left: GUTTER }}>
            {[0, 1, 2, 3, 4].map((day) => (
              <div
                key={day}
                style={{ left: `${day * 20}%` }}
                className="absolute inset-y-0 w-px bg-border"
              />
            ))}
            {EVENTS.map((event) => (
              <EventBlock key={event.title} event={event} reduce={reduce} />
            ))}

            {/* Now line: dashed everywhere, solid + dot over today. */}
            <m.div
              aria-hidden
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{
                duration: reduce ? 0.15 : 0.4,
                delay: lineDelay,
                ease: EASE_OUT_STRONG,
              }}
              style={{ top: nowTop }}
              className="pointer-events-none absolute inset-x-0 z-10 border-t border-dashed border-calendar-now/50"
            />
            <m.div
              aria-hidden
              initial={{ scaleX: reduce ? 1 : 0, opacity: 0 }}
              animate={{ scaleX: 1, opacity: 1 }}
              transition={{
                duration: reduce ? 0.15 : 0.5,
                delay: lineDelay,
                ease: EASE_OUT_STRONG,
              }}
              style={{
                top: nowTop,
                left: `${WEEK.today * 20}%`,
                width: "20%",
                transformOrigin: "left center",
              }}
              className="pointer-events-none absolute z-10 h-0.5 -translate-y-1/2 rounded-full bg-calendar-now"
            />
            <m.span
              aria-hidden
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{
                duration: reduce ? 0.15 : 0.25,
                delay: lineDelay,
                ease: EASE_OUT_STRONG,
              }}
              style={{ top: nowTop, left: `${WEEK.today * 20}%` }}
              className="pointer-events-none absolute z-10 -ml-1 size-2.5 -translate-y-1/2 rounded-full bg-calendar-now"
            />
          </div>
          <m.span
            aria-hidden
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{
              duration: reduce ? 0.15 : 0.3,
              delay: lineDelay,
              ease: EASE_OUT_STRONG,
            }}
            style={{ top: nowTop, width: GUTTER }}
            className="pointer-events-none absolute left-0 z-10 flex -translate-y-1/2 justify-end pr-1"
          >
            <span className="rounded-md bg-calendar-now px-1 py-px font-mono text-[11px] leading-4 text-primary-foreground tabular-nums">
              {clock(WEEK.now)}
            </span>
          </m.span>
        </div>
      </div>
    </div>
  )
}

function Segmented() {
  return (
    <div className="hidden rounded-lg bg-muted p-0.5 text-xs font-medium sm:flex">
      {["Dia", "Semana", "Mês"].map((label) => (
        <span
          key={label}
          className={cn(
            "rounded-md px-3 py-1",
            label === "Semana"
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground"
          )}
        >
          {label}
        </span>
      ))}
    </div>
  )
}

function AppWindow({ reduce }: { reduce: boolean }) {
  return (
    <div
      aria-hidden
      inert
      className="flex h-[600px] w-[540px] shrink-0 flex-col overflow-hidden rounded-[14px] border border-border bg-card text-card-foreground shadow-[0_1px_2px_oklch(0_0_0/0.04),0_24px_64px_-16px_oklch(0_0_0/0.16)] select-none sm:w-[900px] lg:w-[max(900px,66vw)] lg:max-w-[1400px] dark:shadow-[0_1px_2px_oklch(0_0_0/0.4),0_24px_64px_-16px_oklch(0_0_0/0.6)]"
    >
      {/* App bar */}
      <div className="flex h-11 shrink-0 items-center justify-between border-b border-border px-3">
        <div className="flex items-center gap-2 text-[13px] font-medium">
          <LogoMark className="size-4" />
          <span className="text-border">/</span>
          <span className="grid size-5 place-items-center rounded-full bg-muted text-[10px] font-semibold">
            A
          </span>
          Almeida &amp; Costa Advogados
        </div>
        <div className="flex items-center gap-2">
          <div className="hidden h-7 w-40 items-center justify-between rounded-md bg-muted px-2 text-xs text-muted-foreground sm:flex">
            <span className="flex items-center gap-1.5">
              <IconSearch className="size-3.5" />
              Pesquisar
            </span>
            <span className="font-mono text-[10px]">⌘K</span>
          </div>
          <span className="grid size-7 place-items-center rounded-full bg-muted text-[10px] font-semibold">
            MA
          </span>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Toolbar */}
          <div className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border px-4">
            <div className="flex items-baseline gap-2 whitespace-nowrap">
              <span className="font-display text-[17px] font-semibold tracking-tight">
                {WEEK.label}
              </span>
              <span className="hidden text-xs text-muted-foreground lg:inline">
                7 - 11 dez
              </span>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex h-8 items-center rounded-lg border border-border text-xs font-medium">
                <IconChevronLeft className="mx-1.5 size-3.5" />
                <span className="px-1">Hoje</span>
                <IconChevronRight className="mx-1.5 size-3.5" />
              </div>
              <Segmented />
              <div className="flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-medium whitespace-nowrap text-primary-foreground">
                <IconPlus className="size-3.5" />
                Novo evento
              </div>
            </div>
          </div>
          <WeekGrid reduce={reduce} />
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export function SplitVariant() {
  const { reduce, enter } = useEnter()

  return (
    <div className="min-h-svh overflow-x-clip bg-background text-foreground">
      <section className="relative mx-auto flex min-h-[min(860px,100svh)] w-full max-w-[1280px] flex-col lg:max-w-none lg:px-[max(24px,calc((100vw-1280px)/2))]">
        {/* Nav */}
        <m.header
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: reduce ? 0.15 : 0.4, ease: EASE_OUT_STRONG }}
          className="flex items-center justify-between px-4 pt-[max(16px,env(safe-area-inset-top))] pb-2 sm:px-6 lg:px-0 lg:pt-6"
        >
          <a
            href="#"
            className="-ml-1 flex min-h-11 items-center gap-2 rounded-md px-1 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <LogoMark className="size-6" />
            <span className="text-[15px] font-semibold tracking-tight">
              {COPY.brand}
            </span>
          </a>
          <div className="flex items-center gap-1">
            <Button variant="ghost" className="h-11 px-3 sm:h-8">
              {COPY.secondary}
            </Button>
            <Button className="h-11 px-3.5 sm:h-8">{COPY.cta}</Button>
          </div>
        </m.header>

        <div className="grid flex-1 items-center gap-12 pt-10 pb-12 lg:grid-cols-12 lg:gap-0 lg:py-12">
          {/* Copy */}
          <div className="px-4 sm:px-6 lg:col-span-5 lg:px-0 lg:pr-10">
            <m.h1
              {...enter({ y: 12, delay: 0, duration: 0.6 })}
              className="font-display text-[40px] leading-[1.04] font-semibold tracking-[-0.035em] text-balance sm:text-[52px] lg:text-[60px]"
            >
              {COPY.headline}
            </m.h1>
            <m.p
              {...enter({ y: 8, delay: 0.08, duration: 0.5 })}
              className="mt-5 max-w-[46ch] text-base leading-relaxed text-pretty text-muted-foreground sm:text-lg"
            >
              {COPY.sub}
            </m.p>
            <m.div
              {...enter({ y: 6, delay: 0.14, duration: 0.5 })}
              className="mt-8 flex flex-wrap items-center gap-2"
            >
              <StartButton className="h-11 sm:h-10" />
            </m.div>
            <m.ul
              {...enter({ delay: 0.2, duration: 0.5 })}
              className="mt-10 flex flex-col gap-2 border-t border-border pt-5 text-[13px] text-muted-foreground sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4"
            >
              {FACTS.map((fact, i) => (
                <li key={fact} className="flex items-center gap-4">
                  {i > 0 && (
                    <span
                      aria-hidden
                      className="hidden h-3 w-px bg-border sm:block"
                    />
                  )}
                  {fact}
                </li>
              ))}
            </m.ul>
          </div>

          {/* Product: starts at the column, bleeds off the right edge. */}
          <m.div
            {...enter({ x: 32, delay: 0.12, duration: 0.7 })}
            className="min-w-0 pl-4 sm:pl-6 lg:col-span-7 lg:pl-0"
          >
            <AppWindow reduce={reduce} />
          </m.div>
        </div>
      </section>
    </div>
  )
}
