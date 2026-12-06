import { useEffect, useState } from "react"
import { m, useReducedMotion } from "motion/react"

import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import { LogoMark } from "@/components/logo"
import { StartButton } from "@/components/start-button"
import { calendarColorStyle } from "@/lib/calendar/colors"
import { EASE_OUT_STRONG } from "@/lib/motion"

import { ALL_DAY, COPY, EVENTS, WEEK, type SampleEvent } from "../data"

/**
 * Agora: one idea, one living day.
 *
 * Timeline (first run, ms from mount):
 *    0  nav ............ fade (decoration)
 *    0  headline ....... fade + 12px rise, 600  (lead)
 *   90  sub ............ fade + 12px rise, 600
 *  150  CTAs ........... fade + 12px rise, 600
 *  220  day card ....... fade + 12px rise, 600  (support; events ride with it)
 *  560  now line ....... scaleX 0 -> 1 from the left, 500 (signature beat)
 *  980  time pill + dot  fade, 200 as the line lands
 * Idle: nothing loops; once a minute the line glides to the real time
 * (translateY, 600, ease-out).
 * Reduced motion: opacity only, 150, everything together, no draw.
 */

const HOUR_PX = 64
const FIRST = 8
const LAST = 18
const FALLBACK_NOW = 9 * 60 + 32
const HOURS = Array.from({ length: LAST - FIRST + 1 }, (_, i) => FIRST + i)
const GUTTER = 48

const pad = (n: number) => String(n).padStart(2, "0")
const clock = (minutes: number) =>
  `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`

/** The real local time, clamped to the visible day; 09:32 outside of it. */
function currentMinutes() {
  const d = new Date()
  const minutes = d.getHours() * 60 + d.getMinutes()
  return minutes >= FIRST * 60 && minutes <= LAST * 60 ? minutes : FALLBACK_NOW
}

function useMinuteOfDay() {
  const [minutes, setMinutes] = useState(currentMinutes)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const tick = () => {
      setMinutes(currentMinutes())
      timer = setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50)
    }
    timer = setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50)
    return () => clearTimeout(timer)
  }, [])
  return minutes
}

const toY = (minutes: number) => ((minutes - FIRST * 60) / 60) * HOUR_PX

export function AgoraVariant() {
  const reduce = useReducedMotion()

  const rise = (delay: number) =>
    reduce
      ? {
          initial: { opacity: 0 },
          animate: { opacity: 1 },
          transition: { duration: 0.15 },
        }
      : {
          initial: { opacity: 0, y: 12 },
          animate: { opacity: 1, y: 0 },
          transition: {
            duration: 0.6,
            delay: delay / 1000,
            ease: EASE_OUT_STRONG,
          },
        }

  return (
    <div className="min-h-svh overflow-x-clip bg-background text-foreground">
      <m.header
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: reduce ? 0.15 : 0.6, ease: EASE_OUT_STRONG }}
        className="mx-auto flex w-full max-w-6xl items-center justify-between px-[max(1rem,env(safe-area-inset-left))] pt-[max(0.75rem,env(safe-area-inset-top))]"
      >
        <a
          href="#"
          className="-ml-2 flex min-h-11 items-center gap-2 rounded-md px-2 font-medium tracking-tight transition-[scale] duration-150 ease-out outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.97]"
        >
          <LogoMark title="Müller Calendar" className="size-6" />
          <span className="text-[15px]">{COPY.brand}</span>
        </a>
        <nav className="flex items-center gap-1">
          <Button
            variant="ghost"
            className="h-11 px-3 active:scale-[0.97] sm:h-9"
          >
            {COPY.secondary}
          </Button>
          <Button className="h-11 px-4 active:scale-[0.97] sm:h-9">
            {COPY.cta}
          </Button>
        </nav>
      </m.header>

      <main>
        <section className="mx-auto flex max-w-3xl flex-col items-center px-[max(1rem,env(safe-area-inset-left))] pt-16 text-center sm:pt-16">
          <m.h1
            {...rise(0)}
            className="font-display text-[clamp(2.5rem,8vw,4.75rem)] leading-[1.02] font-semibold tracking-[-0.035em] text-balance"
          >
            O que importa, agora.
          </m.h1>
          <m.p
            {...rise(90)}
            className="mt-5 max-w-xl text-base leading-relaxed text-pretty text-muted-foreground sm:text-lg"
          >
            {COPY.sub}
          </m.p>
          <m.div
            {...rise(150)}
            className="mt-8 flex flex-wrap items-center justify-center gap-2"
          >
            <StartButton className="h-11" />
            <Button
              variant="ghost"
              size="lg"
              className="h-11 px-4 active:scale-[0.97]"
            >
              {COPY.secondary}
            </Button>
          </m.div>
        </section>

        <section
          aria-hidden
          className="mx-auto mt-10 flex max-w-[1180px] justify-center px-[max(1rem,env(safe-area-inset-left))] sm:mt-12"
        >
          <div className="-mr-10 hidden w-[340px] shrink-0 origin-right scale-[0.92] [mask-image:linear-gradient(to_left,black,transparent_85%)] opacity-40 xl:block">
            <DayCard day={0} label="Segunda" ghost />
          </div>
          <m.div
            {...rise(220)}
            className="relative z-10 w-full max-w-[460px] xl:w-[460px]"
          >
            <DayCard day={WEEK.today} label="Hoje" live />
          </m.div>
          <div className="-ml-10 hidden w-[340px] shrink-0 origin-left scale-[0.92] [mask-image:linear-gradient(to_right,black,transparent_85%)] opacity-40 xl:block">
            <DayCard day={2} label="Quarta" ghost />
          </div>
        </section>

        <m.p
          {...rise(400)}
          className="px-[max(1rem,env(safe-area-inset-left))] pt-10 pb-[max(4rem,env(safe-area-inset-bottom))] text-center text-sm text-muted-foreground"
        >
          Espaços, papéis, histórico e exportação — sem ruído.
        </m.p>
      </main>
    </div>
  )
}

function DayCard({
  day,
  label,
  live = false,
  ghost = false,
}: {
  day: number
  label: string
  live?: boolean
  /** Neighbour day: grid and events only; header kept invisible for alignment. */
  ghost?: boolean
}) {
  const info = WEEK.days[day]
  const events = EVENTS.filter((e) => e.day === day)
  const allDay = ALL_DAY.filter((e) => e.day === (ghost ? WEEK.today : day))

  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl",
        ghost
          ? "border border-transparent"
          : "border border-border bg-card shadow-sm"
      )}
    >
      <div className={cn(ghost && "invisible")}>
        <div className="flex items-baseline justify-between px-4 pt-4 pb-3">
          <span className="font-display text-lg font-semibold tracking-tight">
            {label}
          </span>
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            {info.short}, {info.date} dez
          </span>
        </div>
        {allDay.length > 0 && (
          <div className="space-y-1 px-4 pb-3">
            {allDay.map((e) => {
              const style = calendarColorStyle(e.color)
              return (
                <div
                  key={e.title}
                  className={cn(
                    "relative overflow-hidden rounded-md border-l-[3px] px-2 py-1 text-xs font-semibold",
                    style.accent
                  )}
                >
                  <span
                    className={cn("absolute inset-0", style.soft)}
                    aria-hidden
                  />
                  <span className="relative block truncate">{e.title}</span>
                </div>
              )
            })}
          </div>
        )}
      </div>
      <div
        className={cn(
          "border-t px-4 py-4",
          ghost ? "border-transparent" : "border-border/70"
        )}
      >
        <div className="relative" style={{ height: (LAST - FIRST) * HOUR_PX }}>
          {HOURS.map((h) => (
            <div
              key={h}
              className="absolute inset-x-0"
              style={{ top: (h - FIRST) * HOUR_PX }}
            >
              <span
                className="absolute top-0 left-0 -translate-y-1/2 font-mono text-[11px] leading-none text-muted-foreground tabular-nums"
                style={{ width: GUTTER - 12 }}
              >
                {pad(h)}:00
              </span>
              <div
                className="absolute right-0 border-t border-border/60"
                style={{ left: GUTTER }}
              />
            </div>
          ))}
          <div
            className="absolute inset-y-0 right-0"
            style={{ left: GUTTER + 4 }}
          >
            {events.map((e) => (
              <EventBlock key={e.title} event={e} />
            ))}
          </div>
          {live && <NowLine />}
        </div>
      </div>
    </div>
  )
}

function EventBlock({ event }: { event: SampleEvent }) {
  const style = calendarColorStyle(event.color)
  const height = (event.minutes / 60) * HOUR_PX - 2
  const end = event.start + event.minutes
  return (
    <div
      className={cn(
        "absolute inset-x-0 flex flex-col justify-center overflow-hidden rounded-md border-l-[3px] px-2",
        style.accent
      )}
      style={{ top: toY(event.start) + 1, height }}
    >
      <span
        className={cn("absolute inset-0 rounded-[inherit]", style.soft)}
        aria-hidden
      />
      <span className="relative truncate text-xs leading-tight font-semibold">
        {event.title}
      </span>
      <span className="relative truncate font-mono text-[11px] leading-tight text-muted-foreground tabular-nums">
        {clock(event.start)} – {clock(end)}
      </span>
    </div>
  )
}

function NowLine() {
  const reduce = useReducedMotion()
  const minutes = useMinuteOfDay()
  const draw = reduce
    ? { initial: { opacity: 0 }, animate: { opacity: 1 } }
    : { initial: { scaleX: 0 }, animate: { scaleX: 1 } }
  const fadeDelay = reduce ? 0 : 0.98

  return (
    <m.div
      initial={false}
      animate={{ y: toY(minutes) }}
      transition={{ duration: 0.6, ease: EASE_OUT_STRONG }}
      className="pointer-events-none absolute inset-x-0 top-0 z-10"
    >
      <m.div
        {...draw}
        transition={{
          duration: reduce ? 0.15 : 0.5,
          delay: reduce ? 0 : 0.56,
          ease: EASE_OUT_STRONG,
        }}
        className="absolute right-0 h-0.5 origin-left -translate-y-1/2 rounded-full bg-calendar-now"
        style={{ left: GUTTER }}
      />
      <m.span
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{
          duration: reduce ? 0.15 : 0.2,
          delay: fadeDelay,
          ease: EASE_OUT_STRONG,
        }}
        className="absolute top-0 left-0 -translate-y-1/2 rounded-md bg-calendar-now px-1.5 py-px font-mono text-[11px] leading-4 text-primary-foreground tabular-nums"
      >
        {clock(minutes)}
      </m.span>
      <m.span
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{
          duration: reduce ? 0.15 : 0.2,
          delay: fadeDelay,
          ease: EASE_OUT_STRONG,
        }}
        className="absolute size-2.5 -translate-y-1/2 rounded-full bg-calendar-now"
        style={{ left: GUTTER - 4 }}
      />
    </m.div>
  )
}
