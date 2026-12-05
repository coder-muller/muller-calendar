import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import {
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconFileExport,
  IconLock,
  IconPlus,
  IconVideo,
} from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import { LogoMark } from "@/components/logo"
import { calendarColorStyle } from "@/lib/calendar/colors"
import { primaryMeetingLink } from "@/lib/calendar/links"

import type { ProtoCalendar, ProtoData, ProtoEvent } from "./data"
import { formatMonth, formatTime } from "./engine"

/**
 * A static stand-in for the real calendar screen (header, sidebar, toolbar,
 * week grid), so each search variant is judged in place. Prototype only.
 */

export type BackdropProps = {
  data: ProtoData
  /** Any day of the period on screen. */
  weekOf: Date
  onWeekChange: (date: Date) => void
  /** null: nothing filtered. A set: events outside it are dimmed. */
  matchIds?: ReadonlySet<string> | null
  /** One event to spotlight (ring), e.g. the result just opened. */
  focusId?: string | null
  onEventClick?: (event: ProtoEvent, element: HTMLElement) => void
  /** In the header, between the space and the avatar. */
  headerSlot?: ReactNode
  /** In the toolbar, just before the view switch. */
  toolbarSlot?: ReactNode
  /** Replaces the toolbar's title (e.g. by an expanded search field). */
  titleOverride?: ReactNode
  /** A strip between the toolbar and the grid (pushes the grid down). */
  belowToolbar?: ReactNode
  /** A panel beside the grid, inside the page (pushes the grid). */
  aside?: ReactNode
  /** Overlays (dialogs, sheets) rendered above everything. */
  children?: ReactNode
}

const HOUR_PX = 52
const FIRST_HOUR = 0
const LAST_HOUR = 24
const START_SCROLL_HOUR = 8

const weekdayFmt = new Intl.DateTimeFormat("pt-BR", { weekday: "short" })

export function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

export function addDays(date: Date, days: number) {
  const d = new Date(date)
  d.setDate(d.getDate() + days)
  return d
}

export function startOfWeek(date: Date) {
  const d = startOfDay(date)
  const dow = (d.getDay() + 6) % 7 // Monday first
  return addDays(d, -dow)
}

function sameDay(a: Date, b: Date) {
  return startOfDay(a).getTime() === startOfDay(b).getTime()
}

function useIsPhone() {
  const query = "(max-width: 47.99rem)"
  const [phone, setPhone] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const on = () => setPhone(mq.matches)
    mq.addEventListener("change", on)
    return () => mq.removeEventListener("change", on)
  }, [])
  return phone
}

/** Days on screen: a Monday-first week, or three days from `weekOf` on a phone. */
export function visibleDays(weekOf: Date, phone: boolean) {
  const first = phone ? startOfDay(weekOf) : startOfWeek(weekOf)
  return Array.from({ length: phone ? 3 : 7 }, (_, i) => addDays(first, i))
}

export { useIsPhone }

/* ---------------------------------------------------------------- header */

function Header({ slot }: { slot?: ReactNode }) {
  return (
    <header className="sticky top-0 z-40 shrink-0 border-b bg-card pt-[env(safe-area-inset-top)]">
      <div className="flex h-14 items-center gap-1 px-3 sm:px-5">
        <span className="flex h-9 shrink-0 items-center gap-2.5 rounded-lg px-2 font-display text-[15px] font-semibold tracking-tight">
          <LogoMark className="size-5 text-foreground" />
          <span className="max-sm:hidden">Müller Calendar</span>
        </span>
        <svg viewBox="0 0 16 30" aria-hidden className="h-7 w-4 shrink-0 text-muted-foreground/40">
          <path d="M11.5 4.5 L4.5 25.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" fill="none" />
        </svg>
        <span className="flex h-9 min-w-0 items-center gap-2 rounded-lg px-2 text-sm font-medium">
          <span className="grid size-5 shrink-0 place-items-center rounded-md bg-foreground text-[10px] font-semibold text-background">
            M
          </span>
          <span className="truncate">Müller Studio</span>
          <IconChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        </span>
        <div className="flex min-w-0 flex-1 justify-center px-2">{slot}</div>
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold text-muted-foreground">
          GM
        </span>
      </div>
    </header>
  )
}

/* --------------------------------------------------------------- sidebar */

function MiniMonth({ weekOf, today }: { weekOf: Date; today: Date }) {
  const month = new Date(weekOf.getFullYear(), weekOf.getMonth(), 1)
  const first = startOfWeek(month)
  const weekStart = startOfWeek(weekOf).getTime()
  const days = Array.from({ length: 42 }, (_, i) => addDays(first, i))
  return (
    <div className="px-3">
      <div className="mb-2 flex items-center justify-between px-1 text-sm font-semibold">
        {formatMonth(month)}
      </div>
      <div className="grid grid-cols-7 text-center text-[11px] text-muted-foreground">
        {["S", "T", "Q", "Q", "S", "S", "D"].map((d, i) => (
          <span key={i} className="py-1">
            {d}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-y-0.5 text-center text-xs tabular-nums">
        {days.map((day) => {
          const inWeek = startOfWeek(day).getTime() === weekStart
          const out = day.getMonth() !== month.getMonth()
          return (
            <span
              key={day.toISOString()}
              className={cn(
                "grid h-7 place-items-center",
                inWeek && "bg-muted first:rounded-l-md [&:nth-child(7n+1)]:rounded-l-md [&:nth-child(7n)]:rounded-r-md",
                out && "text-muted-foreground/50"
              )}
            >
              <span
                className={cn(
                  "grid size-6 place-items-center rounded-full",
                  sameDay(day, today) && "bg-primary font-semibold text-primary-foreground"
                )}
              >
                {day.getDate()}
              </span>
            </span>
          )
        })}
      </div>
    </div>
  )
}

function CalendarList({ calendars }: { calendars: ProtoCalendar[] }) {
  return (
    <div className="px-3">
      <div className="mb-1 px-1 text-xs font-medium text-muted-foreground">Calendários</div>
      <ul className="flex flex-col">
        {calendars.map((c) => {
          const style = calendarColorStyle(c.color)
          return (
            <li key={c.id} className="flex h-8 min-w-0 items-center gap-2.5 rounded-md px-1 text-sm">
              <span className={cn("size-3.5 shrink-0 rounded-[4px]", style.swatch)} />
              <span className="truncate">{c.name}</span>
              {c.visibility === "private" && (
                <IconLock className="ml-auto size-3.5 shrink-0 text-muted-foreground" aria-label="Só eu" />
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/* ------------------------------------------------------------------ grid */

type Placed = { event: ProtoEvent; col: number; cols: number }

function placeDay(events: ProtoEvent[]): Placed[] {
  const sorted = [...events].sort((a, b) => a.start.getTime() - b.start.getTime())
  const placed: Placed[] = []
  let cluster: Placed[] = []
  let clusterEnd = 0
  const flush = () => {
    const cols = Math.max(1, ...cluster.map((p) => p.col + 1))
    cluster.forEach((p) => (p.cols = cols))
    placed.push(...cluster)
    cluster = []
  }
  for (const event of sorted) {
    if (cluster.length > 0 && event.start.getTime() >= clusterEnd) flush()
    const used = new Set(
      cluster.filter((p) => p.event.end.getTime() > event.start.getTime()).map((p) => p.col)
    )
    let col = 0
    while (used.has(col)) col++
    cluster.push({ event, col, cols: 1 })
    clusterEnd = Math.max(clusterEnd, event.end.getTime())
  }
  flush()
  return placed
}

function EventBlock({
  placed,
  calendar,
  dimmed,
  focused,
  onClick,
}: {
  placed: Placed
  calendar: ProtoCalendar
  dimmed: boolean
  focused: boolean
  onClick?: BackdropProps["onEventClick"]
}) {
  const { event, col, cols } = placed
  const style = calendarColorStyle(calendar.color)
  const minutes = (event.end.getTime() - event.start.getTime()) / 60_000
  const top = ((event.start.getHours() - FIRST_HOUR) * 60 + event.start.getMinutes()) * (HOUR_PX / 60)
  const height = Math.max(18, minutes * (HOUR_PX / 60) - 2)
  const oneLine = minutes < 35
  return (
    <button
      type="button"
      data-event-id={event.id}
      data-focused={focused || undefined}
      onClick={(e) => onClick?.(event, e.currentTarget)}
      className={cn(
        "absolute flex flex-col overflow-hidden rounded-md border-l-[3px] bg-card px-1.5 text-left outline-none",
        "transition-[opacity,box-shadow] duration-150 ease-(--ease-out-strong) focus-visible:ring-2 focus-visible:ring-ring",
        oneLine ? "justify-center" : "py-1",
        style.accent,
        dimmed && "opacity-25",
        focused && "z-20 shadow-[0_0_0_2px_var(--card),0_0_0_4px_var(--foreground)]"
      )}
      style={{
        top,
        height,
        left: `calc(${(col / cols) * 100}% + 2px)`,
        width: `calc(${100 / cols}% - 4px)`,
      }}
    >
      <span aria-hidden className={cn("pointer-events-none absolute inset-0", style.soft)} />
      <span className="relative flex min-w-0 items-center gap-1 text-xs leading-tight font-semibold">
        <span className={cn("min-w-0 flex-1", oneLine ? "truncate" : "line-clamp-2")}>{event.title}</span>
        {oneLine ? (
          <span className="shrink-0 font-mono text-[11px] font-normal text-muted-foreground tabular-nums">
            {formatTime(event.start)}
          </span>
        ) : (
          <span className="flex shrink-0 items-center gap-0.5 text-muted-foreground max-md:hidden">
            {calendar.visibility === "private" && <IconLock className="size-3" aria-label="Privado" />}
            {primaryMeetingLink(event.links) && <IconVideo className="size-3" aria-label="Videochamada" />}
          </span>
        )}
      </span>
      {!oneLine && (
        <span className="relative truncate font-mono text-[11px] leading-tight text-muted-foreground tabular-nums">
          {formatTime(event.start)} – {formatTime(event.end)}
        </span>
      )}
    </button>
  )
}

function WeekGrid({
  data,
  days,
  direction,
  matchIds,
  focusId,
  onEventClick,
}: {
  data: ProtoData
  days: Date[]
  direction: -1 | 0 | 1
  matchIds: ReadonlySet<string> | null
  focusId: string | null
  onEventClick?: BackdropProps["onEventClick"]
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const calendars = useMemo(() => new Map(data.calendars.map((c) => [c.id, c])), [data.calendars])
  const first = days[0]!.getTime()
  const last = addDays(days.at(-1)!, 1).getTime()
  const inRange = useMemo(
    () => data.events.filter((e) => e.start.getTime() < last && e.end.getTime() > first),
    [data.events, first, last]
  )

  useEffect(() => {
    scroller.current?.scrollTo({ top: START_SCROLL_HOUR * HOUR_PX })
  }, [])

  // Bring the spotlighted event into view (no smooth scroll: it is a jump).
  useEffect(() => {
    if (!focusId) return
    const el = scroller.current?.querySelector<HTMLElement>(`[data-event-id="${focusId}"]`)
    if (!el || !scroller.current) return
    const box = scroller.current
    const top = el.offsetTop - box.clientHeight / 3
    box.scrollTo({ top: Math.max(0, top) })
  }, [focusId, first])

  const now = data.today
  const cols = `3.5rem repeat(${days.length}, minmax(0, 1fr))`
  const slide = direction === 1 ? "animate-slide-in-next" : direction === -1 ? "animate-slide-in-prev" : ""

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-card">
      {/* Day heads */}
      <div className="grid shrink-0 border-b" style={{ gridTemplateColumns: cols }}>
        <span />
        {days.map((day) => {
          const isToday = sameDay(day, now)
          return (
            <div key={day.toISOString()} className="flex items-center justify-center gap-1.5 py-2 text-sm">
              <span className="text-muted-foreground capitalize">{weekdayFmt.format(day).replace(".", "")}</span>
              <span
                className={cn(
                  "grid size-7 place-items-center rounded-full font-mono font-semibold tabular-nums",
                  isToday && "bg-primary text-primary-foreground"
                )}
              >
                {day.getDate()}
              </span>
            </div>
          )
        })}
      </div>
      {/* All-day */}
      <div className="grid shrink-0 border-b" style={{ gridTemplateColumns: cols }}>
        <span className="py-1.5 pr-2 text-right text-[11px] text-muted-foreground">dia todo</span>
        {days.map((day) => {
          const items = inRange.filter((e) => e.allDay && sameDay(e.start, day))
          return (
            <div key={day.toISOString()} className="flex min-w-0 flex-col gap-0.5 border-l p-0.5">
              {items.map((event) => {
                const cal = calendars.get(event.calendarId)!
                const style = calendarColorStyle(cal.color)
                const dimmed = matchIds !== null && !matchIds.has(event.id)
                return (
                  <button
                    key={event.id}
                    type="button"
                    data-event-id={event.id}
                    onClick={(e) => onEventClick?.(event, e.currentTarget)}
                    className={cn(
                      "relative truncate rounded-[5px] px-1.5 py-0.5 text-left text-xs font-semibold transition-[opacity,box-shadow] duration-150",
                      dimmed && "opacity-25",
                      focusId === event.id && "shadow-[0_0_0_2px_var(--card),0_0_0_4px_var(--foreground)]"
                    )}
                  >
                    <span aria-hidden className={cn("absolute inset-0 rounded-[inherit]", style.soft)} />
                    <span className="relative">{event.title}</span>
                  </button>
                )
              })}
            </div>
          )
        })}
      </div>
      {/* Hours */}
      <div ref={scroller} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div
          key={first}
          className={cn("relative grid", slide)}
          style={{ gridTemplateColumns: cols, height: (LAST_HOUR - FIRST_HOUR) * HOUR_PX }}
        >
          <div className="relative">
            {Array.from({ length: LAST_HOUR - FIRST_HOUR - 1 }, (_, i) => i + FIRST_HOUR + 1).map((h) => (
              <span
                key={h}
                className="absolute right-2 -translate-y-1/2 font-mono text-[11px] text-muted-foreground tabular-nums"
                style={{ top: (h - FIRST_HOUR) * HOUR_PX }}
              >
                {String(h).padStart(2, "0")}:00
              </span>
            ))}
          </div>
          {days.map((day) => {
            const weekend = day.getDay() === 0 || day.getDay() === 6
            const timed = inRange.filter((e) => !e.allDay && sameDay(e.start, day))
            const placed = placeDay(timed)
            return (
              <div key={day.toISOString()} className="relative border-l">
                {weekend && <div className="pointer-events-none absolute inset-0 bg-hatch opacity-40" />}
                {Array.from({ length: LAST_HOUR - FIRST_HOUR }, (_, i) => (
                  <div key={i} className="absolute inset-x-0 border-t" style={{ top: i * HOUR_PX }} />
                ))}
                {sameDay(day, now) && (
                  <div
                    className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-calendar-now"
                    style={{ top: (now.getHours() * 60 + now.getMinutes()) * (HOUR_PX / 60) }}
                  />
                )}
                {placed.map((p) => (
                  <EventBlock
                    key={p.event.id}
                    placed={p}
                    calendar={calendars.get(p.event.calendarId)!}
                    dimmed={matchIds !== null && !matchIds.has(p.event.id)}
                    focused={focusId === p.event.id}
                    {...(onEventClick ? { onClick: onEventClick } : {})}
                  />
                ))}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

/* --------------------------------------------------------------- toolbar */

const rangeFmt = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short" })

function Toolbar({
  days,
  onStep,
  onToday,
  slot,
  titleOverride,
}: {
  days: Date[]
  onStep: (dir: -1 | 1) => void
  onToday: () => void
  slot?: ReactNode
  titleOverride?: ReactNode
}) {
  const first = days[0]!
  const last = days.at(-1)!
  return (
    <div className="@container shrink-0 border-b bg-background">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 px-3 py-2 md:flex-nowrap md:gap-3 md:px-4 md:py-3">
        {titleOverride ?? (
          <div className="min-w-0 flex-1 md:px-1">
            <div className="truncate font-display text-lg leading-tight font-semibold tracking-tight">
              {formatMonth(days[Math.floor(days.length / 2)]!)}
            </div>
            <div className="truncate text-xs text-muted-foreground">
              {rangeFmt.format(first)} – {rangeFmt.format(last)}
            </div>
          </div>
        )}
        <div className={cn("flex h-11 shrink-0 items-center rounded-lg border bg-card shadow-xs", titleOverride != null && "max-md:hidden")}>
          <button type="button" aria-label="Período anterior" onClick={() => onStep(-1)} className="grid h-full w-9 place-items-center text-muted-foreground hover:text-foreground">
            <IconChevronLeft className="size-4" />
          </button>
          <button type="button" onClick={onToday} className="h-full border-x px-3 text-sm font-medium">
            Hoje
          </button>
          <button type="button" aria-label="Próximo período" onClick={() => onStep(1)} className="grid h-full w-9 place-items-center text-muted-foreground hover:text-foreground">
            <IconChevronRight className="size-4" />
          </button>
        </div>
        {slot}
        <Button variant="ghost" aria-label="Exportar" className="h-11 w-9 shrink-0 px-0 text-muted-foreground max-md:hidden">
          <IconFileExport aria-hidden />
        </Button>
        <div className="flex h-11 shrink-0 items-center gap-0.5 rounded-lg bg-muted p-0.5 text-sm max-md:w-full max-md:basis-full">
          {["Dia", "Semana", "Mês"].map((label) => (
            <span
              key={label}
              className={cn(
                "grid h-full min-w-12 place-items-center rounded-md px-3 font-medium max-md:flex-1",
                label === "Semana" ? "bg-primary text-primary-foreground shadow-xs" : "text-muted-foreground"
              )}
            >
              {label}
            </span>
          ))}
        </div>
        <Button className="h-11 shrink-0 gap-1.5 rounded-lg px-3.5 max-md:hidden">
          <IconPlus aria-hidden />
          Novo evento
        </Button>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ page */

export function Backdrop({
  data,
  weekOf,
  onWeekChange,
  matchIds = null,
  focusId = null,
  onEventClick,
  headerSlot,
  toolbarSlot,
  titleOverride,
  belowToolbar,
  aside,
  children,
}: BackdropProps) {
  const phone = useIsPhone()
  const days = visibleDays(weekOf, phone)
  // Derived during render, so the new period mounts already sliding the right way.
  const first = days[0]!.getTime()
  const [prevFirst, setPrevFirst] = useState(first)
  const [direction, setDirection] = useState<-1 | 0 | 1>(0)
  if (first !== prevFirst) {
    setPrevFirst(first)
    setDirection(first > prevFirst ? 1 : -1)
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background text-foreground">
      <Header slot={headerSlot} />
      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-[264px] shrink-0 flex-col gap-6 border-r bg-sidebar py-4 lg:flex">
          <MiniMonth weekOf={weekOf} today={data.today} />
          <CalendarList calendars={data.calendars} />
        </aside>
        <main className="flex min-w-0 flex-1 flex-col">
          <Toolbar
            days={days}
            onStep={(dir) => onWeekChange(addDays(weekOf, dir * (phone ? 3 : 7)))}
            onToday={() => onWeekChange(data.today)}
            slot={toolbarSlot}
            titleOverride={titleOverride}
          />
          {belowToolbar}
          <WeekGrid
            data={data}
            days={days}
            direction={direction}
            matchIds={matchIds}
            focusId={focusId}
            {...(onEventClick ? { onEventClick } : {})}
          />
        </main>
        {aside}
      </div>
      {children}
    </div>
  )
}
