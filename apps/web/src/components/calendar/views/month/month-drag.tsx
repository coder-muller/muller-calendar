import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  closestCenter,
  defaultDropAnimationSideEffects,
  pointerWithin,
  useSensor,
  useSensors,
} from "@dnd-kit/core"
import type {
  Announcements,
  ClientRect,
  CollisionDetection,
  DragEndEvent,
  DragStartEvent,
  DropAnimation,
  KeyboardCoordinateGetter,
} from "@dnd-kit/core"
import { restrictToWindowEdges } from "@dnd-kit/modifiers"
import { m, useReducedMotion } from "motion/react"
import { createContext, useContext, useMemo, useRef, useState } from "react"
import type { ReactNode } from "react"

import { apiErrorMessage } from "@/lib/api"
import {
  addDays,
  addMinutes,
  differenceInMinutes,
  formatDayLong,
  parseDateKey,
  startOfDay,
} from "@/lib/calendar/dates"
import { useUpdateEvent } from "@/lib/calendar/mutations"
import { toast } from "@/lib/toast"

import { LongPressTouchSensor } from "../time-grid/dnd-sensors"
import type { MonthItem } from "./month-items"

/** What every draggable carries: the item, where it is grabbed, its overlay. */
export type MonthDragData = {
  item: MonthItem
  /** The day it is grabbed from; null = work it out from the pointer. */
  from: Date | null
  /** The lifted copy shown in the drag overlay. */
  overlay: ReactNode
}

type MonthDrag = {
  /** The event being dragged, so every segment of a bar can dim. */
  activeItemId: string | null
  /** A click right after a drop is the drop's, not a request to open. */
  recentlyDragged: () => boolean
}

const MonthDragContext = createContext<MonthDrag>({
  activeItemId: null,
  recentlyDragged: () => false,
})

export function useMonthDrag(): MonthDrag {
  return useContext(MonthDragContext)
}

function isDragData(value: unknown): value is MonthDragData {
  return (
    typeof value === "object" &&
    value !== null &&
    "item" in value &&
    "overlay" in value &&
    "from" in value
  )
}

function readDragData(value: unknown): MonthDragData | null {
  return isDragData(value) ? value : null
}

function readDay(value: unknown): Date | null {
  if (
    typeof value === "object" &&
    value !== null &&
    "day" in value &&
    value.day instanceof Date
  ) {
    return value.day
  }
  return null
}

// --- motion ---------------------------------------------------------------

/** One spring for the whole gesture: lift, drop and cancel. */
const SPRING = { type: "spring", duration: 0.35, bounce: 0.25 } as const
const LIFT = { scale: 1.04, rotate: -1.5 }
const SETTLE_SECONDS = 0.5
const DROP_FALLBACK_EASING = "cubic-bezier(0.34, 1.3, 0.64, 1)"

/**
 * The same spring as `SPRING`, sampled into a CSS `linear()` easing, so the
 * drop animation (which dnd-kit runs with WAAPI) overshoots and settles
 * exactly like the lift. Duration/bounce follow Motion's definition.
 */
function springEasing(duration: number, bounce: number): string {
  if (
    typeof CSS === "undefined" ||
    !CSS.supports("animation-timing-function", "linear(0, 1)")
  ) {
    return DROP_FALLBACK_EASING
  }
  const zeta = 1 - bounce
  const omega = (2 * Math.PI) / duration
  const damped = omega * Math.sqrt(1 - zeta * zeta)
  const points = 40
  const samples = Array.from({ length: points + 1 }, (_, index) => {
    if (index === points) {
      return 1
    }
    const t = (index / points) * SETTLE_SECONDS
    const value =
      1 -
      Math.exp(-zeta * omega * t) *
        (Math.cos(damped * t) +
          ((zeta * omega) / damped) * Math.sin(damped * t))
    return Math.round(value * 10_000) / 10_000
  })
  return `linear(${samples.join(", ")})`
}

const hideSource = defaultDropAnimationSideEffects({
  styles: { active: { opacity: "0" } },
})

function dropAnimation(reduced: boolean): DropAnimation {
  if (reduced) {
    return {
      duration: 150,
      easing: "cubic-bezier(0.23, 1, 0.32, 1)",
      sideEffects: hideSource,
    }
  }
  const easing = springEasing(SPRING.duration, SPRING.bounce)
  return {
    duration: SETTLE_SECONDS * 1000,
    easing,
    sideEffects: (args) => {
      const cleanup = hideSource(args)
      // The lifted look (scale + tilt) settles back with the same spring.
      const face = args.dragOverlay.node.firstElementChild
      const settle =
        face instanceof HTMLElement
          ? face.animate(
              [
                { transform: getComputedStyle(face).transform },
                { transform: "none" },
              ],
              {
                duration: SETTLE_SECONDS * 1000,
                easing,
                fill: "both",
              }
            )
          : null
      return () => {
        settle?.cancel()
        cleanup?.()
      }
    },
  }
}

// --- geometry -------------------------------------------------------------

/** Whole days from `from` to `to` (rounded, so a DST day cannot skew it). */
function daysBetween(from: Date, to: Date): number {
  return Math.round(
    (startOfDay(to).getTime() - startOfDay(from).getTime()) / 86_400_000
  )
}

/**
 * The item shifted by `delta` days: same time of day, same duration (an
 * all-day event stays all-day).
 */
function shiftSpan(item: MonthItem, delta: number) {
  const start = addDays(item.start, delta)
  const end = item.allDay
    ? addDays(item.end, delta)
    : addMinutes(start, differenceInMinutes(item.end, item.start))
  return { start, end }
}

type Point = { x: number; y: number }

function pointOf(event: Event | null, rect: ClientRect | null): Point | null {
  if (event instanceof MouseEvent) {
    return { x: event.clientX, y: event.clientY }
  }
  if (typeof TouchEvent !== "undefined" && event instanceof TouchEvent) {
    const touch = event.touches[0] ?? event.changedTouches[0]
    if (touch) {
      return { x: touch.clientX, y: touch.clientY }
    }
  }
  return rect
    ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
    : null
}

/**
 * The month's day cells carry `data-day`, but so do the sidebar's mini month
 * and the date pickers: every lookup is scoped to the month grid's own root.
 */
const MONTH_GRID = "[data-month-grid]"

/** The day cell under a point. */
function dayAt(point: Point | null): Date | null {
  if (!point) {
    return null
  }
  const grid = document.querySelector<HTMLElement>(MONTH_GRID)
  if (!grid) {
    return null
  }
  for (const cell of grid.querySelectorAll<HTMLElement>("[data-day]")) {
    const rect = cell.getBoundingClientRect()
    if (
      point.x >= rect.left &&
      point.x <= rect.right &&
      point.y >= rect.top &&
      point.y <= rect.bottom
    ) {
      return parseDateKey(cell.dataset.day ?? "")
    }
  }
  return null
}

// --- sensors --------------------------------------------------------------

/** Arrows move a day (left/right) or a week (up/down) in the month grid. */
const coordinateGetter: KeyboardCoordinateGetter = (
  event,
  { currentCoordinates }
) => {
  const cell = document.querySelector<HTMLElement>(`${MONTH_GRID} [data-day]`)
  const rect = cell?.getBoundingClientRect()
  if (!rect) {
    return undefined
  }
  const { x, y } = currentCoordinates
  switch (event.code) {
    case "ArrowRight":
      return { x: x + rect.width, y }
    case "ArrowLeft":
      return { x: x - rect.width, y }
    case "ArrowDown":
      return { x, y: y + rect.height }
    case "ArrowUp":
      return { x, y: y - rect.height }
    default:
      return undefined
  }
}

/** The cell under the pointer; with the keyboard, the cell nearest the card. */
const detectCollisions: CollisionDetection = (args) =>
  args.pointerCoordinates ? pointerWithin(args) : closestCenter(args)

const INSTRUCTIONS =
  "Para pegar o evento, pressione Espaço. Use as setas para escolher outro dia, Espaço ou Enter para soltar e Esc para cancelar."

function titleOf(value: unknown): string {
  return readDragData(value)?.item.title ?? "Evento"
}

function dayLabel(value: unknown): string {
  const day = readDay(value)
  return day ? formatDayLong(day) : "fora do calendário"
}

const announcements: Announcements = {
  onDragStart: ({ active }) =>
    `${titleOf(active.data.current)} levantado. Use as setas para escolher o dia.`,
  onDragOver: ({ active, over }) =>
    `${titleOf(active.data.current)} sobre ${dayLabel(over?.data.current)}.`,
  onDragEnd: ({ active, over }) =>
    over
      ? `${titleOf(active.data.current)} movido para ${dayLabel(over.data.current)}.`
      : `${titleOf(active.data.current)} solto fora do calendário.`,
  onDragCancel: ({ active }) =>
    `Movimento cancelado. ${titleOf(active.data.current)} voltou ao lugar.`,
}

// --- provider -------------------------------------------------------------

type Move = { start: Date; end: Date; token: number }

/**
 * Drag and drop of events between the days of the month. Cells are
 * droppables, editable cards (and, on phones, agenda rows) are draggables.
 * A drop moves the event by the day difference through `useUpdateEvent`
 * (optimistic). Until that settles, the move is also applied here, in the
 * same render that ends the drag, so the card is already in the new cell when
 * the drop animation measures where to land.
 */
export function MonthDnd({
  items,
  children,
}: {
  items: MonthItem[]
  children: (items: MonthItem[]) => ReactNode
}) {
  const reduced = useReducedMotion() ?? false
  const update = useUpdateEvent()
  const [moves, setMoves] = useState<ReadonlyMap<string, Move>>(new Map())
  const [active, setActive] = useState<MonthDragData | null>(null)
  const fromDay = useRef<Date | null>(null)
  const lastEnd = useRef(0)
  const token = useRef(0)

  const sensors = useSensors(
    // Mouse (and pen) here; a finger belongs to the long-press TouchSensor.
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(LongPressTouchSensor, {
      activationConstraint: { delay: 250, tolerance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter,
      // Enter stays "open the event"; Space lifts.
      keyboardCodes: {
        start: ["Space"],
        cancel: ["Escape"],
        end: ["Space", "Enter"],
      },
    })
  )

  const shifted = useMemo(
    () =>
      moves.size === 0
        ? items
        : items.map((item) => {
            const move = moves.get(item.id)
            return move ? { ...item, start: move.start, end: move.end } : item
          }),
    [items, moves]
  )

  const context = useMemo<MonthDrag>(
    () => ({
      activeItemId: active?.item.id ?? null,
      recentlyDragged: () => performance.now() - lastEnd.current < 350,
    }),
    [active]
  )

  const handleStart = ({ active: dragged, activatorEvent }: DragStartEvent) => {
    const data = readDragData(dragged.data.current)
    setActive(data)
    fromDay.current =
      data?.from ?? dayAt(pointOf(activatorEvent, dragged.rect.current.initial))
    if ("touches" in activatorEvent) {
      navigator.vibrate?.(10)
    }
  }

  const handleEnd = ({ active: dragged, over }: DragEndEvent) => {
    lastEnd.current = performance.now()
    setActive(null)

    const data = readDragData(dragged.data.current)
    const event = data?.item.event
    const from = fromDay.current
    const to = readDay(over?.data.current)
    if (!data || !event || !from || !to) {
      return
    }
    const delta = daysBetween(from, to)
    if (delta === 0) {
      return
    }

    const { start, end } = shiftSpan(data.item, delta)
    token.current += 1
    const mine = token.current
    setMoves((previous) =>
      new Map(previous).set(event.id, { start, end, token: mine })
    )

    update
      .mutateAsync({
        id: event.id,
        eventId: event.eventId,
        recurrence: event.series?.rule ?? null,
        calendarId: event.calendarId,
        title: event.title,
        description: event.description ?? "",
        allDay: event.allDay,
        links: event.links,
        start,
        end,
      })
      .catch((error: unknown) => {
        toast.error(apiErrorMessage(error, "Não foi possível mover o evento."))
      })
      .finally(() => {
        setMoves((previous) => {
          if (previous.get(event.id)?.token !== mine) {
            return previous
          }
          const next = new Map(previous)
          next.delete(event.id)
          return next
        })
      })
  }

  const handleCancel = () => {
    lastEnd.current = performance.now()
    setActive(null)
  }

  return (
    <MonthDragContext value={context}>
      <DndContext
        sensors={sensors}
        collisionDetection={detectCollisions}
        modifiers={[restrictToWindowEdges]}
        accessibility={{
          announcements,
          screenReaderInstructions: { draggable: INSTRUCTIONS },
        }}
        onDragStart={handleStart}
        onDragEnd={handleEnd}
        onDragCancel={handleCancel}
      >
        {children(shifted)}
        <DragOverlay dropAnimation={dropAnimation(reduced)}>
          {active ? (
            <m.div
              className="size-full"
              initial={{ scale: 1, rotate: 0 }}
              animate={reduced ? undefined : LIFT}
              transition={SPRING}
            >
              {active.overlay}
            </m.div>
          ) : null}
        </DragOverlay>
      </DndContext>
    </MonthDragContext>
  )
}
