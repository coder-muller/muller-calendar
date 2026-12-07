/*
 * The app window under the hero: a coded copy of the week view, drawn with
 * the real calendar colours, that plays one short scene on a loop.
 *
 * Entrance (part of the hero timeline, see landing-hero.tsx): the window
 * carries the grid, so nothing inside rises with it; events land as a wave
 * in reading order and the now line draws in with the first one.
 *
 * The scene, once the wave has settled (ms into each loop):
 *
 *      0  ghost cursor ....... arrives over Wednesday, 10:45: it glides in
 *                              from 48px down-right while fading in (650ms
 *                              ease-out, opacity 450ms), never popping in
 *    900  press + drag ....... the cursor travels down to 12:15 while the
 *                              draft block grows with it: same 700ms,
 *                              same ease-in-out, one gesture
 *   1700  release ............ the draft turns into the event (colour and
 *                              title cross-fade, 200ms); the command card
 *                              pops from the event's side (160ms)
 *   2600  cursor ............. glides to "Mover para…" (600ms), presses
 *   3600  card ............... the calendar list slides in (150ms)
 *   4200  cursor ............. glides to "Audiências" (600ms), presses
 *   5100  event .............. takes the new colour (200ms) as the card
 *                              leaves (110ms); the cursor stays put a beat
 *   5800  cursor ............. leaves the way it came: drifts 40px down-right
 *                              while fading out (600ms ease-out)
 *   8400  event .............. fades away (200ms); the loop rests, restarts
 *
 * Between loops the cursor jumps back to its start while invisible, so the
 * next take begins with the same glide in.
 *
 * It only plays while the window is on screen and the tab is visible; under
 * reduced motion it never plays and the week stays still.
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
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type Ref,
} from "react"

import { cn } from "@workspace/ui/lib/utils"

import { waveDelays } from "@/components/demo-week"
import { RepeatGlyph } from "@/components/calendar/views/repeat-glyph"
import { formatMinutes } from "@/lib/calendar/dates"
import { calendarColorStyle } from "@/lib/calendar/colors"
import { EASE_OUT_STRONG } from "@/lib/motion"

import {
  ALL_DAY,
  CALENDARS,
  EVENTS,
  WEEK,
  calendarById,
  layoutDay,
  type SampleEvent,
} from "./sample-week"
import { SceneCard } from "./scene-card"
import { usePlaying, useSteps } from "./use-loop"

const GUTTER = 44
const FIRST_MINUTE = WEEK.firstHour * 60
const HOURS = Array.from(
  { length: WEEK.lastHour - WEEK.firstHour + 1 },
  (_, i) => WEEK.firstHour + i
)
const GRID_HOURS = HOURS.length - 1

/** A span of minutes as a length, scaled by the grid's `--hour` height. */
const hours = (minutes: number) => `calc(var(--hour) * ${minutes / 60})`

/** Events land as a wave, starting once the window has nearly settled. */
const WAVE_START = 0.67
const WAVE_DELAYS = waveDelays(EVENTS.length, WAVE_START)
/** The scene waits for the wave to finish before its first take. */
const SCENE_START_MS = 2000

const EASE_IN_OUT = [0.77, 0, 0.175, 1] as const

/* The scene's script. Each step lasts this long, then the next begins. */
const STEPS = [
  700, //  0  rest, cursor hidden just off the start of the drag
  900, //  1  cursor glides in
  800, //  2  press + drag, the draft grows
  900, //  3  release: event + card
  700, //  4  cursor to "Mover para…"
  300, //  5  press
  600, //  6  calendar list
  600, //  7  cursor to "Audiências"
  400, //  8  press: the event moves
  700, //  9  card gone, the cursor stays a beat
  2600, // 10  cursor drifts away; the event rests in its new colour
  900, // 11  the event fades away
] as const

/** Where the cursor comes from and goes to: down-right of its mark. */
const CURSOR_OFFSET = { x: 40, y: 32 }

type CursorPhase = "hidden" | "enter" | "drag" | "move" | "exit"

const SCENE = {
  day: 2,
  start: 10 * 60 + 45,
  minutes: 90,
  title: "Reunião com o perito",
  from: "geral",
  to: "audiencias",
} as const

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value))

function EventBlock({
  event,
  index,
  placement,
  reduce,
}: {
  event: SampleEvent
  index: number
  placement: { lane: number; lanes: number }
  reduce: boolean
}) {
  const style = calendarColorStyle(calendarById(event.calendar).color)
  const titleOnly = event.minutes < 55
  const twoLines = event.minutes >= 75
  const rise = 8 - 3 * (index / (EVENTS.length - 1))
  const width = 100 / placement.lanes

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
        left: `calc(${placement.lane * width}% + 2px)`,
        width: `calc(${width}% - 4px)`,
        transformOrigin: "top left",
      }}
      className={cn(
        "absolute mt-px flex flex-col overflow-hidden rounded-md border-l-[3px] bg-card px-1.5 max-sm:px-1",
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
          {formatMinutes(event.start)}
          <span className="max-sm:hidden">
            {" - "}
            {formatMinutes(event.start + event.minutes)}
          </span>
        </span>
      )}
    </m.div>
  )
}

/**
 * The scene's own block. One element from draft to event: the draft grows
 * by scaleY from its top (the text sits outside the scaled layer, so it never
 * stretches), then its tint cross-fades into the calendar's colour.
 */
function SceneBlock({
  step,
  blockRef,
}: {
  step: number
  blockRef: Ref<HTMLDivElement>
}) {
  const present = step >= 2 && step <= 10
  const draft = step === 2
  const calendar = step >= 8 ? SCENE.to : SCENE.from
  const style = calendarColorStyle(calendarById(calendar).color)

  return (
    <AnimatePresence>
      {present ? (
        <m.div
          ref={blockRef}
          key="scene"
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{
            opacity: 0,
            scale: 0.96,
            transition: { duration: 0.2, ease: EASE_OUT_STRONG },
          }}
          style={{
            top: hours(SCENE.start - FIRST_MINUTE),
            height: `calc(${hours(SCENE.minutes)} - 2px)`,
            transformOrigin: "top left",
          }}
          className="absolute inset-x-[2px] z-10 mt-px"
        >
          <m.div
            initial={{ scaleY: 1 / 6 }}
            animate={{ scaleY: 1 }}
            transition={{ duration: 0.7, ease: EASE_IN_OUT }}
            style={{ transformOrigin: "top" }}
            className="absolute inset-0"
          >
            <span
              className={cn(
                "absolute inset-0 rounded-md bg-foreground/[0.06] shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--foreground)_28%,transparent)] transition-opacity duration-200",
                draft ? "opacity-100" : "opacity-0"
              )}
            />
            <span
              className={cn(
                "absolute inset-0 overflow-hidden rounded-md border-l-[3px] bg-card transition-[opacity,border-color] duration-200",
                style.accent,
                draft ? "opacity-0" : "opacity-100"
              )}
            >
              <span
                className={cn(
                  "absolute inset-0 transition-[background-color] duration-200",
                  style.soft
                )}
              />
            </span>
          </m.div>
          <div className="relative flex flex-col px-2 py-1 max-sm:px-1.5">
            <span className="grid text-[11px] leading-tight font-semibold sm:text-xs">
              <span
                className={cn(
                  "col-start-1 row-start-1 truncate transition-opacity duration-200",
                  draft ? "opacity-100" : "opacity-0"
                )}
              >
                Novo evento
              </span>
              <span
                className={cn(
                  "col-start-1 row-start-1 line-clamp-2 transition-opacity duration-200",
                  draft ? "opacity-0" : "opacity-100"
                )}
              >
                {SCENE.title}
              </span>
            </span>
            <span
              className={cn(
                "truncate font-mono text-[10px] leading-tight text-muted-foreground tabular-nums transition-opacity duration-200 sm:text-[11px]",
                draft ? "opacity-0" : "opacity-100"
              )}
            >
              {formatMinutes(SCENE.start)}
              <span className="max-sm:hidden">
                {" - "}
                {formatMinutes(SCENE.start + SCENE.minutes)}
              </span>
            </span>
          </div>
        </m.div>
      ) : null}
    </AnimatePresence>
  )
}

function GhostCursor({
  at,
  phase,
  pressed,
}: {
  at: { x: number; y: number }
  phase: CursorPhase
  pressed: boolean
}) {
  const away = phase === "hidden" || phase === "exit"
  const travel =
    phase === "hidden"
      ? { duration: 0 }
      : phase === "enter"
        ? { duration: 0.65, ease: EASE_OUT_STRONG }
        : phase === "exit"
          ? { duration: 0.6, ease: EASE_OUT_STRONG }
          : { duration: phase === "drag" ? 0.7 : 0.6, ease: EASE_IN_OUT }
  return (
    <m.div
      className="pointer-events-none absolute top-0 left-0 z-40"
      initial={false}
      animate={{
        x: at.x + (away ? CURSOR_OFFSET.x : 0),
        y: at.y + (away ? CURSOR_OFFSET.y : 0),
        opacity: away ? 0 : 1,
      }}
      transition={{
        x: travel,
        y: travel,
        opacity:
          phase === "hidden"
            ? { duration: 0 }
            : { duration: 0.45, ease: EASE_OUT_STRONG },
      }}
    >
      <m.svg
        width="20"
        height="22"
        viewBox="0 0 20 22"
        animate={{ scale: pressed ? 0.88 : 1 }}
        transition={{ duration: 0.12, ease: EASE_OUT_STRONG }}
        style={{ transformOrigin: "3px 2px" }}
        className="drop-shadow-[0_2px_4px_rgb(0_0_0/0.25)]"
      >
        <path
          d="M3 2.2v15.6c0 .6.7.9 1.1.5l3.7-3.6 2.6 5.6c.2.4.7.6 1.1.4l1.9-.9c.4-.2.6-.7.4-1.1l-2.6-5.5h5.1c.6 0 .9-.7.5-1.1L4.1 1.7C3.7 1.3 3 1.6 3 2.2Z"
          fill="var(--foreground)"
          stroke="var(--background)"
          strokeWidth="1.4"
        />
      </m.svg>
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
    <aside className="hidden w-[196px] shrink-0 flex-col gap-4 border-r border-border p-3 md:flex">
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

/** Where the card sits next to the scene's event, inside the frame. */
type Placement = {
  style: CSSProperties
  origin: string
}

const CARD_WIDTH = 272
const CARD_GAP = 8

function placeCard(event: DOMRect, frame: DOMRect): Placement {
  const top = event.top - frame.top
  const left = event.left - frame.left
  const right = event.right - frame.left
  if (frame.width >= 640) {
    if (right + CARD_GAP + CARD_WIDTH <= frame.width - 8) {
      return {
        style: { top: top - 4, left: right + CARD_GAP },
        origin: "left center",
      }
    }
    return {
      style: { top: top - 4, left: Math.max(8, left - CARD_GAP - CARD_WIDTH) },
      origin: "right center",
    }
  }
  const width = Math.min(CARD_WIDTH, frame.width - 16)
  return {
    style: {
      top: event.bottom - frame.top + CARD_GAP,
      left: clamp(
        left + (right - left) / 2 - width / 2,
        8,
        frame.width - width - 8
      ),
    },
    origin: "center top",
  }
}

/** The point the cursor's tip rests on, relative to the frame. */
function pointIn(node: Element | null, frame: DOMRect, fx: number, fy: number) {
  if (!node) return null
  const box = node.getBoundingClientRect()
  return {
    x: box.left - frame.left + box.width * fx,
    y: box.top - frame.top + box.height * fy,
  }
}

export function WeekWindow({ reduce }: { reduce: boolean }) {
  const frame = useRef<HTMLDivElement>(null)
  const sceneColumn = useRef<HTMLDivElement>(null)
  const block = useRef<HTMLDivElement>(null)
  const moveRow = useRef<HTMLDivElement>(null)
  const targetRow = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
  const visible = usePlaying(frame)
  const playedStep = useSteps(visible && ready, STEPS)
  // Reduced motion switched on mid-take: drop the scene, keep the week still.
  const step = reduce ? 0 : playedStep
  const [cursor, setCursor] = useState({ x: 0, y: 0 })
  const [placement, setPlacement] = useState<Placement | null>(null)

  useEffect(() => {
    const timer = setTimeout(() => setReady(true), SCENE_START_MS)
    return () => clearTimeout(timer)
  }, [])

  // Aim the cursor (and seat the card) for each step of the script.
  useLayoutEffect(() => {
    const box = frame.current?.getBoundingClientRect()
    const column = sceneColumn.current
    if (!box || !column) return
    const columnBox = column.getBoundingClientRect()
    const grid = columnBox.height / GRID_HOURS / 60
    const x = columnBox.left - box.left + columnBox.width * 0.42
    const startY =
      columnBox.top - box.top + (SCENE.start - FIRST_MINUTE) * grid + 6
    const endY =
      columnBox.top -
      box.top +
      (SCENE.start + SCENE.minutes - FIRST_MINUTE) * grid -
      6
    let next: { x: number; y: number } | null = null
    if (step <= 1) next = { x, y: startY }
    else if (step <= 3) next = { x, y: endY }
    else if (step <= 6) next = pointIn(moveRow.current, box, 0.4, 0.55)
    // From 9 on the card is gone: the cursor stays where it last pressed.
    else if (step <= 8) next = pointIn(targetRow.current, box, 0.4, 0.55)
    if (next) setCursor(next)
    if (step === 3 && block.current) {
      setPlacement(placeCard(block.current.getBoundingClientRect(), box))
    }
  }, [step])

  const cardOpen = step >= 3 && step <= 8 && placement !== null
  const calendar = step >= 8 ? SCENE.to : SCENE.from

  return (
    <m.div
      ref={frame}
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
      className="pointer-events-none relative mx-auto mt-14 w-full max-w-[1080px] select-none sm:mt-20"
    >
      <div className="overflow-hidden rounded-[14px] border border-border bg-card [mask-image:linear-gradient(to_bottom,#000_calc(100%-120px),transparent_100%)] text-card-foreground shadow-[0_1px_2px_rgb(0_0_0/0.04),0_8px_24px_-8px_rgb(0_0_0/0.08),0_32px_64px_-24px_rgb(0_0_0/0.14)]">
        <TopBar />
        <div className="flex">
          <Sidebar />
          <div className="min-w-0 flex-1 [--cols:3] md:[--cols:5]">
            {/* Header: gutter + one cell per day, today in an ink circle. */}
            <div
              className="grid border-b border-border"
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
              className="grid border-b border-border"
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
                        <span className={cn("absolute inset-0", style.soft)} />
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
                {WEEK.days.map((day, dayIndex) => {
                  const today = EVENTS.filter((event) => event.day === dayIndex)
                  const lanes = layoutDay(today)
                  return (
                    <div
                      key={day.date}
                      ref={dayIndex === SCENE.day ? sceneColumn : undefined}
                      className={cn(
                        "relative border-l border-border",
                        dayIndex > 2 && "max-md:hidden"
                      )}
                    >
                      {today.map((event) => (
                        <EventBlock
                          key={event.id}
                          event={event}
                          index={EVENTS.indexOf(event)}
                          placement={
                            lanes.get(event.id) ?? { lane: 0, lanes: 1 }
                          }
                          reduce={reduce}
                        />
                      ))}
                      {dayIndex === SCENE.day ? (
                        <SceneBlock step={step} blockRef={block} />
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
        {cardOpen ? (
          <m.div
            key="card"
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{
              opacity: 1,
              scale: 1,
              transition: { duration: 0.16, ease: EASE_OUT_STRONG },
            }}
            exit={{
              opacity: 0,
              scale: 0.98,
              transition: { duration: 0.11, ease: EASE_OUT_STRONG },
            }}
            style={{ ...placement.style, transformOrigin: placement.origin }}
            className="absolute z-30 w-[min(272px,calc(100%-16px))] overflow-hidden rounded-[12px] bg-popover text-popover-foreground shadow-[0_0_0_1px_oklch(0_0_0/0.07),0_2px_4px_oklch(0_0_0/0.03),0_16px_40px_-12px_oklch(0_0_0/0.18)] dark:shadow-[0_0_0_1px_oklch(1_0_0/0.09),0_16px_40px_-12px_oklch(0_0_0/0.6)]"
          >
            <SceneCard
              title={SCENE.title}
              when={`Quarta, 9 de dez. · ${formatMinutes(SCENE.start)} – ${formatMinutes(SCENE.start + SCENE.minutes)}`}
              calendar={calendar}
              target={SCENE.to}
              moving={step >= 6 && step <= 8}
              hover={
                step === 5 ? "move" : step === 7 || step === 8 ? "target" : null
              }
              reduce={reduce}
              moveRow={moveRow}
              targetRow={targetRow}
            />
          </m.div>
        ) : null}
      </AnimatePresence>

      <GhostCursor
        at={cursor}
        phase={
          step === 1
            ? "enter"
            : step === 2
              ? "drag"
              : step >= 3 && step <= 9
                ? "move"
                : step === 10
                  ? "exit"
                  : "hidden"
        }
        pressed={step === 2 || step === 5 || step === 8}
      />
    </m.div>
  )
}
