/*
 * The app window under the hero: a working copy of the week view, drawn with
 * the real calendar colors. Drag on the grid to create an event (tap on a
 * phone), click an event for its command card. Whatever the visitor touches
 * becomes the event the rest of the page follows (see story.tsx).
 *
 * Its entrance is part of the hero timeline (see landing-hero.tsx): the window
 * carries the grid, so nothing inside rises with it; events then land as a
 * wave in reading order and the now line draws in with the first one.
 * After that, only the visitor's own actions move anything:
 *
 *   new event ......... pops in (scale .96 + fade, 180ms) where the drag ended
 *   deleted event ..... fades and shrinks out (140ms); neighbours keep still
 *   moved calendar .... the block's colour cross-fades (200ms)
 */
import {
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconPlus,
  IconVideo,
} from "@tabler/icons-react"
import { AnimatePresence, m } from "motion/react"
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react"

import { cn } from "@workspace/ui/lib/utils"

import { waveDelays } from "@/components/demo-week"
import { RepeatGlyph } from "@/components/calendar/views/repeat-glyph"
import { formatMinutes } from "@/lib/calendar/dates"
import { calendarColorStyle } from "@/lib/calendar/colors"
import { EASE_OUT_STRONG } from "@/lib/motion"

import { EventCard } from "./event-card"
import {
  ALL_DAY,
  CALENDARS,
  EVENTS,
  WEEK,
  calendarById,
  describeDay,
  layoutDay,
  type SampleEvent,
} from "./sample-week"
import { useStory } from "./story"

const GUTTER = 44
const FIRST_MINUTE = WEEK.firstHour * 60
const LAST_MINUTE = WEEK.lastHour * 60
const HOURS = Array.from(
  { length: WEEK.lastHour - WEEK.firstHour + 1 },
  (_, i) => WEEK.firstHour + i
)
const GRID_HOURS = HOURS.length - 1
const SNAP = 15
/** A press that travels less than this is a click, not a drag. */
const DRAG_SLOP = 4
const TAP_SLOP = 10
/** How long after creating a block its own trailing click is ignored. */
const CLICK_GUARD_MS = 400

/** A span of minutes as a length, scaled by the grid's `--hour` height. */
const hours = (minutes: number) => `calc(var(--hour) * ${minutes / 60})`

/** Events land as a wave, starting once the window has nearly settled. */
const WAVE_START = 0.67
const WAVE_DELAYS = waveDelays(EVENTS.length, WAVE_START)
const SAMPLE_INDEX = new Map(EVENTS.map((event, index) => [event.id, index]))

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value))

type Draft = { day: number; start: number; end: number }
type Open = { id: string; editing: boolean }

function EventBlock({
  event,
  placement,
  reduce,
  followed,
  selected,
  onOpen,
  register,
}: {
  event: SampleEvent
  placement: { lane: number; lanes: number }
  reduce: boolean
  followed: boolean
  selected: boolean
  onOpen: (id: string) => void
  register: (id: string, node: HTMLButtonElement | null) => void
}) {
  const style = calendarColorStyle(calendarById(event.calendar).color)
  const titleOnly = event.minutes < 55
  const twoLines = event.minutes >= 75
  const sample = SAMPLE_INDEX.get(event.id)
  const wave = sample !== undefined
  const rise = wave ? 8 - 3 * (sample / (EVENTS.length - 1)) : 4
  const width = 100 / placement.lanes

  return (
    <m.button
      type="button"
      ref={(node) => register(event.id, node)}
      onClick={() => onOpen(event.id)}
      aria-haspopup="dialog"
      aria-expanded={selected}
      aria-label={`${event.title}, ${describeDay(event.day)}, ${formatMinutes(event.start)} às ${formatMinutes(event.start + event.minutes)}`}
      initial={{ opacity: 0, scale: reduce ? 1 : 0.96, y: reduce ? 0 : rise }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{
        opacity: 0,
        scale: reduce ? 1 : 0.96,
        transition: { duration: 0.14, ease: EASE_OUT_STRONG },
      }}
      transition={{
        duration: reduce ? 0.15 : wave ? 0.4 : 0.18,
        delay: reduce || !wave ? 0 : (WAVE_DELAYS[sample] ?? 0),
        ease: EASE_OUT_STRONG,
      }}
      style={{
        top: hours(event.start - FIRST_MINUTE),
        height: `calc(${hours(event.minutes)} - 2px)`,
        left: `calc(${placement.lane * width}% + 2px)`,
        width: `calc(${width}% - 4px)`,
        transformOrigin: "top left",
      }}
      className={cn(
        "group/event absolute mt-px flex cursor-default flex-col overflow-hidden rounded-md border-l-[3px] bg-card px-1.5 text-left transition-[border-color,box-shadow] duration-200 ease-[var(--ease-out-strong)] outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:px-1",
        titleOnly ? "justify-center" : "py-1",
        style.accent,
        selected
          ? "z-10 shadow-[0_0_0_1.5px_var(--foreground)]"
          : followed &&
              "shadow-[0_0_0_1px_color-mix(in_oklab,var(--foreground)_22%,transparent)]"
      )}
    >
      <span
        aria-hidden
        className={cn(
          "absolute inset-0 rounded-[inherit] transition-[background-color] duration-200",
          style.soft,
          "[@media(hover:hover)]:group-hover/event:brightness-[0.97]"
        )}
      />
      <span className="relative flex w-full min-w-0 items-start gap-1 text-[11px] leading-tight font-semibold sm:text-xs">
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
            {event.meeting && <IconVideo aria-hidden className="size-3" />}
            {event.repeats && <RepeatGlyph />}
          </span>
        )}
      </span>
      {!titleOnly && (
        <span className="relative truncate font-mono text-[10px] leading-tight text-muted-foreground tabular-nums sm:text-[11px]">
          {formatMinutes(event.start)}
          <span className="max-sm:hidden">
            {" - "}
            {formatMinutes(event.start + event.minutes)}
          </span>
        </span>
      )}
    </m.button>
  )
}

function NowLine({ reduce }: { reduce: boolean }) {
  const delay = reduce ? 0 : WAVE_DELAYS[0]
  const nowTop = hours(WEEK.now - FIRST_MINUTE)
  const colWidth = `calc((100% - ${GUTTER}px) / var(--cols))`

  return (
    <div
      aria-hidden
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
            {formatMinutes(WEEK.now)}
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
    <aside
      aria-hidden
      className="hidden w-[196px] shrink-0 flex-col gap-4 border-r border-border p-3 select-none md:flex"
    >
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
              key={calendar.id}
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

function TopBar({ onNew }: { onNew: () => void }) {
  return (
    <div className="flex h-12 items-center gap-3 border-b border-border px-3 sm:h-14 sm:px-4">
      <span
        aria-hidden
        className="grid size-6 shrink-0 place-items-center rounded-md bg-foreground text-[10px] font-semibold text-background select-none"
      >
        AC
      </span>
      <span className="min-w-0 truncate text-[13px] font-semibold select-none">
        Almeida &amp; Costa Advogados
      </span>
      <span className="ml-auto flex items-center gap-2">
        <span
          aria-hidden
          className="hidden items-center gap-1 text-muted-foreground md:flex"
        >
          <IconChevronLeft className="size-4" />
          <IconChevronRight className="size-4" />
        </span>
        <span
          aria-hidden
          className="flex h-8 items-center rounded-md border border-border px-2.5 text-xs font-medium select-none max-[380px]:hidden"
        >
          Hoje
        </span>
        <span
          aria-hidden
          className="hidden h-8 items-center gap-0.5 rounded-md bg-muted p-0.5 text-xs font-medium text-muted-foreground select-none sm:flex"
        >
          <span className="px-2.5">Dia</span>
          <span className="rounded-[7px] bg-foreground px-2.5 py-1.5 text-background">
            Semana
          </span>
          <span className="px-2.5">Mês</span>
        </span>
        <button
          type="button"
          onClick={onNew}
          className="flex h-8 items-center gap-1.5 rounded-md bg-primary pr-2.5 pl-2 text-xs font-medium text-primary-foreground transition-transform duration-150 ease-[var(--ease-out-strong)] outline-none select-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.96] pointer-coarse:h-9"
        >
          <IconPlus aria-hidden className="size-3.5" stroke={2.25} />
          Evento
        </button>
      </span>
    </div>
  )
}

/** Where the card sits next to its event, inside the window's frame. */
type Placement = {
  style: CSSProperties
  side: "left" | "right" | "top" | "bottom"
}

const CARD_WIDTH = 288
const CARD_GAP = 8

function placeCard(event: DOMRect, frame: DOMRect): Placement {
  const top = event.top - frame.top
  const left = event.left - frame.left
  const right = event.right - frame.left
  if (frame.width >= 640) {
    const cardTop = clamp(top - 4, 8, frame.height - 320)
    if (right + CARD_GAP + CARD_WIDTH <= frame.width - 8) {
      return { style: { top: cardTop, left: right + CARD_GAP }, side: "left" }
    }
    return {
      style: { top: cardTop, left: Math.max(8, left - CARD_GAP - CARD_WIDTH) },
      side: "right",
    }
  }
  // Phones: under the event, or above it when it sits low in the window.
  const centre = clamp(
    left + (right - left) / 2 - CARD_WIDTH / 2,
    8,
    Math.max(8, frame.width - CARD_WIDTH - 8)
  )
  if (event.bottom - frame.top < frame.height * 0.55) {
    return {
      style: { top: event.bottom - frame.top + CARD_GAP, left: centre },
      side: "top",
    }
  }
  return {
    style: { bottom: frame.bottom - event.top + CARD_GAP, left: centre },
    side: "bottom",
  }
}

let created = 0

export function WeekWindow({ reduce }: { reduce: boolean }) {
  const story = useStory()
  const frame = useRef<HTMLDivElement>(null)
  const buttons = useRef(new Map<string, HTMLButtonElement>())
  const [open, setOpen] = useState<Open | null>(null)
  const [placement, setPlacement] = useState<Placement | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const createdAt = useRef(-Infinity)
  const press = useRef<{
    day: number
    anchor: number
    x: number
    y: number
    touch: boolean
    dragging: boolean
    column: HTMLElement
  } | null>(null)
  const register = useCallback((id: string, node: HTMLButtonElement | null) => {
    if (node) buttons.current.set(id, node)
    else buttons.current.delete(id)
  }, [])

  const openId = open?.id
  const openEvent = open
    ? story.events.find((event) => event.id === open.id)
    : undefined

  // Keep the card glued to its event: on open, when the window resizes and
  // when the block itself changes size (a new neighbour shares its lane).
  useLayoutEffect(() => {
    if (!openId) return undefined
    const node = buttons.current.get(openId)
    const box = frame.current
    if (!node || !box) return undefined
    const measure = () =>
      setPlacement(
        placeCard(node.getBoundingClientRect(), box.getBoundingClientRect())
      )
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    observer.observe(box)
    return () => observer.disconnect()
  }, [openId])

  const close = (restoreFocus: boolean) => {
    setOpen(null)
    if (restoreFocus && openId) {
      buttons.current.get(openId)?.focus({ preventScroll: true })
    }
  }

  // A press outside the card closes it; the grid's own press handler knows
  // the card was open and only closes instead of starting a new event.
  useEffect(() => {
    if (!openId) return undefined
    const onDown = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Node)) return
      const card = frame.current?.querySelector("[role=dialog]")
      if (card?.contains(target)) return
      for (const node of buttons.current.values()) {
        if (node.contains(target)) return
      }
      setOpen(null)
    }
    document.addEventListener("pointerdown", onDown)
    return () => document.removeEventListener("pointerdown", onDown)
  }, [openId])

  const openCard = (id: string, editing = false) => {
    // The click that follows a tap lands on the block the tap just created.
    if (performance.now() - createdAt.current < CLICK_GUARD_MS) return
    if (open?.id === id && !editing) {
      close(false)
      return
    }
    story.follow(id)
    setOpen({ id, editing })
  }

  /** A tap opens the card on its rows: no keyboard jumping up uninvited. */
  const createAt = (
    day: number,
    start: number,
    end: number,
    editing = true
  ) => {
    created += 1
    const id = `novo-${created}`
    const begin = clamp(start, FIRST_MINUTE, LAST_MINUTE - SNAP)
    const minutes = clamp(end - begin, SNAP, LAST_MINUTE - begin)
    createdAt.current = performance.now()
    story.create({
      id,
      title: "Novo evento",
      day,
      start: begin,
      minutes,
      calendar: "geral",
    })
    setOpen({ id, editing })
  }

  const minuteAt = (column: HTMLElement, clientY: number) => {
    const box = column.getBoundingClientRect()
    const ratio = clamp((clientY - box.top) / box.height, 0, 1)
    const raw = FIRST_MINUTE + ratio * GRID_HOURS * 60
    return clamp(
      Math.floor(raw / SNAP) * SNAP,
      FIRST_MINUTE,
      LAST_MINUTE - SNAP
    )
  }

  const onColumnDown = (
    event: ReactPointerEvent<HTMLDivElement>,
    day: number
  ) => {
    if (event.target !== event.currentTarget || event.button !== 0) return
    if (open) return // this press only closes the card
    const column = event.currentTarget
    const anchor = minuteAt(column, event.clientY)
    const touch = event.pointerType === "touch"
    press.current = {
      day,
      anchor,
      x: event.clientX,
      y: event.clientY,
      touch,
      dragging: false,
      column,
    }
    if (!touch) {
      event.preventDefault()
      column.setPointerCapture(event.pointerId)
    }
  }

  const onColumnMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = press.current
    if (!current || current.touch) return
    const travel = Math.abs(event.clientY - current.y)
    if (!current.dragging && travel < DRAG_SLOP) return
    current.dragging = true
    const minute = minuteAt(current.column, event.clientY)
    setDraft({
      day: current.day,
      start: Math.min(current.anchor, minute),
      end: Math.max(current.anchor, minute) + SNAP,
    })
  }

  const onColumnUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = press.current
    press.current = null
    if (!current) return
    if (current.touch) {
      const travel = Math.hypot(
        event.clientX - current.x,
        event.clientY - current.y
      )
      if (travel < TAP_SLOP)
        createAt(current.day, current.anchor, current.anchor + 60, false)
      return
    }
    const minute = minuteAt(current.column, event.clientY)
    setDraft(null)
    if (!current.dragging) {
      createAt(current.day, current.anchor, current.anchor + 60)
      return
    }
    createAt(
      current.day,
      Math.min(current.anchor, minute),
      Math.max(current.anchor, minute) + SNAP
    )
  }

  const onColumnCancel = () => {
    press.current = null
    setDraft(null)
  }

  const showHistory = (id: string) => {
    story.follow(id)
    close(false)
    document.getElementById("historico")?.scrollIntoView({
      behavior: reduce ? "auto" : "smooth",
      block: "start",
    })
  }

  const byDay = WEEK.days.map((_, day) =>
    story.events.filter((event) => event.day === day)
  )

  return (
    <m.div
      ref={frame}
      initial={{ opacity: 0, y: reduce ? 0 : 16, scale: reduce ? 1 : 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{
        duration: reduce ? 0.15 : 0.7,
        delay: reduce ? 0 : 0.22,
        ease: EASE_OUT_STRONG,
      }}
      style={{ transformOrigin: "top center" }}
      className="relative mx-auto mt-14 w-full max-w-[1080px] sm:mt-20"
    >
      <div
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a labelled region of the demo, not a form's fieldset
        role="group"
        aria-label="Demonstração da agenda: arraste ou toque na grade para criar um evento"
        className="overflow-hidden rounded-[14px] border border-border bg-card [mask-image:linear-gradient(to_bottom,#000_calc(100%-120px),transparent_100%)] text-card-foreground shadow-[0_1px_2px_rgb(0_0_0/0.04),0_8px_24px_-8px_rgb(0_0_0/0.08),0_32px_64px_-24px_rgb(0_0_0/0.14)]"
      >
        <TopBar onNew={() => createAt(WEEK.today, 11 * 60, 12 * 60)} />
        <div className="flex">
          <Sidebar />
          <div className="min-w-0 flex-1 [--cols:3] md:[--cols:5]">
            {/* Header: gutter + one cell per day, today in an ink circle. */}
            <div
              aria-hidden
              className="grid border-b border-border select-none"
              style={{
                gridTemplateColumns: `${GUTTER}px repeat(var(--cols), minmax(0, 1fr))`,
              }}
            >
              <div className="flex items-end justify-end pr-1.5 pb-2 font-mono text-[10px] leading-none text-muted-foreground tabular-nums max-md:hidden">
                GMT-3
              </div>
              <div className="md:hidden" />
              {WEEK.days.map((day, index) => {
                const today = index === WEEK.today
                return (
                  <div
                    key={day.date}
                    className={cn(
                      "relative flex h-11 flex-col items-center justify-center gap-0.5 border-l border-border sm:h-12 sm:flex-row sm:gap-2",
                      index > 2 && "max-md:hidden"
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
                      <span className="absolute inset-x-0 bottom-0 h-0.5 bg-primary" />
                    )}
                  </div>
                )
              })}
            </div>

            {/* All-day strip. */}
            <div
              aria-hidden
              className="grid border-b border-border select-none"
              style={{
                gridTemplateColumns: `${GUTTER}px repeat(var(--cols), minmax(0, 1fr))`,
              }}
            >
              <div />
              {WEEK.days.map((day, index) => {
                const item = ALL_DAY.find((entry) => entry.day === index)
                const style = item
                  ? calendarColorStyle(calendarById(item.calendar).color)
                  : null
                return (
                  <div
                    key={day.date}
                    className={cn(
                      "h-7 border-l border-border py-[3px]",
                      index > 2 && "max-md:hidden"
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
              className="relative [--hour:52px] sm:[--hour:56px]"
              style={{ height: hours(GRID_HOURS * 60) }}
            >
              {HOURS.map((hour, row) => (
                <div
                  key={hour}
                  aria-hidden
                  className={cn(
                    "pointer-events-none absolute inset-x-0 select-none",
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
                {WEEK.days.map((day, dayIndex) => {
                  const placements = layoutDay(byDay[dayIndex] ?? [])
                  return (
                    <div
                      key={day.date}
                      onPointerDown={(event) => onColumnDown(event, dayIndex)}
                      onPointerMove={onColumnMove}
                      onPointerUp={onColumnUp}
                      onPointerCancel={onColumnCancel}
                      className={cn(
                        "relative cursor-crosshair touch-pan-y border-l border-border [-webkit-tap-highlight-color:transparent]",
                        dayIndex > 2 && "max-md:hidden"
                      )}
                    >
                      <AnimatePresence>
                        {(byDay[dayIndex] ?? []).map((event) => (
                          <EventBlock
                            key={event.id}
                            event={event}
                            placement={
                              placements.get(event.id) ?? { lane: 0, lanes: 1 }
                            }
                            reduce={reduce}
                            followed={event.id === story.storyId}
                            selected={event.id === open?.id}
                            onOpen={openCard}
                            register={register}
                          />
                        ))}
                      </AnimatePresence>
                      {draft && draft.day === dayIndex ? (
                        <div
                          aria-hidden
                          className="pointer-events-none absolute inset-x-[2px] z-10 mt-px flex flex-col rounded-md bg-foreground/[0.06] px-1.5 py-1 shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--foreground)_28%,transparent)]"
                          style={{
                            top: hours(draft.start - FIRST_MINUTE),
                            height: `calc(${hours(draft.end - draft.start)} - 2px)`,
                          }}
                        >
                          <span className="truncate text-[11px] leading-tight font-semibold sm:text-xs">
                            Novo evento
                          </span>
                          <span className="truncate font-mono text-[10px] leading-tight text-muted-foreground tabular-nums sm:text-[11px]">
                            {formatMinutes(draft.start)} –{" "}
                            {formatMinutes(draft.end)}
                          </span>
                        </div>
                      ) : null}
                    </div>
                  )
                })}
              </div>
              <NowLine reduce={reduce} />
            </div>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {open && openEvent && placement ? (
          <EventCard
            key={open.id}
            event={openEvent}
            editing={open.editing}
            reduce={reduce}
            side={placement.side}
            style={placement.style}
            onEdit={(editing) => setOpen({ id: open.id, editing })}
            onRename={(title) => story.update(open.id, { title })}
            onMove={(calendar) => story.update(open.id, { calendar })}
            onHistory={() => showHistory(open.id)}
            onDelete={() => {
              setOpen(null)
              story.remove(open.id)
            }}
            onClose={() => close(true)}
          />
        ) : null}
      </AnimatePresence>
    </m.div>
  )
}
