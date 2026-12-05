import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react"
import {
  KeyboardSensor,
  useSensor,
  useSensors,
  type Announcements,
  type AutoScrollOptions,
  type CollisionDetection,
  type DndContextProps,
  type DropAnimationFunction,
  type Modifier,
} from "@dnd-kit/core"
import type { KeyboardCoordinateGetter } from "@dnd-kit/core"
import { restrictToFirstScrollableAncestor } from "@dnd-kit/modifiers"
import { animate } from "motion/react"

import {
  addDays,
  addMinutes,
  atMinutes,
  differenceInMinutes,
  formatTime,
  formatWeekdayShort,
  minutesOfDay,
  snapMinutes,
  startOfDay,
  toDateKey,
} from "@/lib/calendar/dates"
import type { TimedPlacement } from "@/lib/calendar/layout"
import type { VisibleEvent } from "@/lib/calendar/types"

import { LongPressTouchSensor, MousePenSensor } from "./dnd-sensors"
import { RESIZE_PREFIX } from "./event-block"
import { placementBox } from "./event-card"
import { clamp, MINUTES_PER_DAY, SNAP_MINUTES } from "./geometry"
import { slotRect, type DragGeometry } from "./drop-slot"
import { LIFT_SPRING, springOr } from "./springs"

const DAY_PREFIX = "day:"

/** The droppable id of a day column. */
export function dayDroppableId(day: Date): string {
  return `${DAY_PREFIX}${toDateKey(day)}`
}

/** A card lifted by a mouse needs 4px; a finger needs to rest 250ms. */
const MOUSE_DISTANCE = 4
const TOUCH_DELAY = 250
const TOUCH_TOLERANCE = 6
/** The dashed slot and the lifted card are held this long after a resize. */
const RESIZE_SETTLE_MS = 240
/** Safety net: the landing is cleared even if the drop animation never ran. */
const LANDING_FALLBACK_MS = 900

export type DragState = {
  kind: "move" | "resize"
  event: VisibleEvent
  /** The range the snap points at right now. */
  start: Date
  end: Date
  /** The column the preview is in. */
  dayIndex: number
  /** Released: the card is settling and the block waits under it. */
  phase: "active" | "landing"
  geometry: DragGeometry
}

type Session = {
  kind: "move" | "resize"
  event: VisibleEvent
  days: Date[]
  /** Column the drag started in. */
  grabIndex: number
  perMinute: number
  /** Grid y (px) of the edge that snaps: the start, or the end when resizing. */
  originPx: number
  stepPx: number
  scroller: HTMLElement | null
  scrollTop0: number
  /** The block, to land back on when nothing changed. */
  node: HTMLElement | null
  geometry: DragGeometry
}

type Resolved = { start: Date; end: Date; dayIndex: number }

/** The range a drag of `deltaY` content pixels over column `overId` means. */
function resolveDrag(
  session: Session,
  deltaY: number,
  overId: string | null
): Resolved {
  const { event, days } = session
  const minuteDelta = deltaY / session.perMinute

  if (session.kind === "move") {
    const overIndex = overId?.startsWith(DAY_PREFIX)
      ? days.findIndex(
          (day) => toDateKey(day) === overId.slice(DAY_PREFIX.length)
        )
      : -1
    const dayIndex = overIndex === -1 ? session.grabIndex : overIndex
    const minutes = clamp(
      snapMinutes(minutesOfDay(event.start) + minuteDelta),
      0,
      MINUTES_PER_DAY - SNAP_MINUTES
    )
    const start = atMinutes(
      addDays(startOfDay(event.start), dayIndex - session.grabIndex),
      minutes
    )
    return {
      start,
      end: new Date(
        start.getTime() + (event.end.getTime() - event.start.getTime())
      ),
      dayIndex,
    }
  }

  const origin = startOfDay(event.start)
  const startOffset = differenceInMinutes(event.start, origin)
  const endOffset = differenceInMinutes(event.end, origin)
  const target = clamp(
    snapMinutes(endOffset + minuteDelta),
    startOffset + SNAP_MINUTES,
    Math.min(
      Math.max(MINUTES_PER_DAY, endOffset),
      startOffset + MINUTES_PER_DAY - 1
    )
  )
  return {
    start: event.start,
    end: addMinutes(origin, target),
    dayIndex: session.grabIndex,
  }
}

/** The column under the card's centre; only x matters, columns are full height. */
const collideByColumn: CollisionDetection = ({
  collisionRect,
  droppableRects,
  droppableContainers,
}) => {
  const centre = collisionRect.left + collisionRect.width / 2
  let best: { id: string | number; distance: number } | null = null
  for (const container of droppableContainers) {
    const rect = droppableRects.get(container.id)
    if (!rect) {
      continue
    }
    const distance =
      centre < rect.left
        ? rect.left - centre
        : Math.max(0, centre - (rect.left + rect.width))
    if (!best || distance < best.distance) {
      best = { id: container.id, distance }
    }
  }
  return best ? [{ id: best.id }] : []
}

function samePlace(a: DragState, b: Resolved) {
  return (
    a.dayIndex === b.dayIndex &&
    a.start.getTime() === b.start.getTime() &&
    a.end.getTime() === b.end.getTime()
  )
}

type Options = {
  gridRef: RefObject<HTMLDivElement | null>
  scrollerRef: RefObject<HTMLDivElement | null>
  days: Date[]
  columns: TimedPlacement<VisibleEvent>[][]
  eventsById: ReadonlyMap<string, VisibleEvent>
  reduce: boolean
  onCommit: (event: VisibleEvent, start: Date, end: Date) => void
}

/**
 * Moving and resizing events with dnd-kit.
 *
 * - Sensors: mouse/pen after 4px, touch after a 250ms rest (so scrolling
 *   stays the browser's), keyboard with Space to lift, arrows to move (15
 *   min vertically, a day sideways), Space/Enter to drop, Esc to cancel.
 *   Enter is left to the block's own click, so a keyboard user can still
 *   open an event.
 * - The snap is a modifier (15 minutes, in grid space); the column comes from
 *   the droppable under the card's centre; auto-scroll is limited to the
 *   grid's own scroller.
 * - The lifted card is a `DragOverlay`; the block stays as a dashed
 *   placeholder and a dashed slot springs between the snapped positions.
 *   On drop the card springs into the slot (about 3% overshoot) and the
 *   optimistic update lands under it, so nothing flashes or jumps twice.
 * - A bottom-edge drag (`resize:<id>`) has no overlay: the block's own
 *   height springs between steps.
 *
 * React state changes only when the snapped place changes.
 */
export function useEventDnd({
  gridRef,
  scrollerRef,
  days,
  columns,
  eventsById,
  reduce,
  onCommit,
}: Options) {
  const [drag, setDrag] = useState<DragState | null>(null)
  const session = useRef<Session | null>(null)
  const landing = useRef<{ left: number; top: number } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  /** Bumped per drag, so a landing that ends late never clears a new drag. */
  const run = useRef(0)
  const latest = useRef({ days, columns, eventsById, reduce, onCommit })

  useLayoutEffect(() => {
    latest.current = { days, columns, eventsById, reduce, onCommit }
  })

  useEffect(() => () => clearTimeout(timer.current), [])

  const finish = useCallback(() => {
    clearTimeout(timer.current)
    setDrag(null)
  }, [])

  const sensors = useSensors(
    useSensor(MousePenSensor, {
      activationConstraint: { distance: MOUSE_DISTANCE },
    }),
    useSensor(LongPressTouchSensor, {
      activationConstraint: { delay: TOUCH_DELAY, tolerance: TOUCH_TOLERANCE },
    }),
    useSensor(KeyboardSensor, {
      keyboardCodes: {
        start: ["Space"],
        cancel: ["Escape"],
        end: ["Space", "Enter"],
      },
      coordinateGetter: useCallback<KeyboardCoordinateGetter>(
        (event, { currentCoordinates }) => {
          const current = session.current
          if (!current) {
            return undefined
          }
          const column = current.geometry.gridWidth / current.geometry.columns
          const { x, y } = currentCoordinates
          switch (event.code) {
            case "ArrowUp":
              event.preventDefault()
              return { x, y: y - current.stepPx }
            case "ArrowDown":
              event.preventDefault()
              return { x, y: y + current.stepPx }
            case "ArrowLeft":
            case "ArrowRight":
              // Always ours while lifted: the page shortcuts must not page
              // the calendar under the card, even with a single column.
              event.preventDefault()
              if (current.geometry.columns < 2) {
                return undefined
              }
              return {
                x: x + (event.code === "ArrowLeft" ? -column : column),
                y,
              }
            default:
              return undefined
          }
        },
        []
      ),
    })
  )

  /**
   * Snaps the lifted card to 15 minutes in grid space. Scrolling while a
   * drag is on (auto-scroll) moves the grid under a card that stays with the
   * pointer, so the snap works on `translation + scrolled distance`.
   */
  const snapModifier = useCallback<Modifier>(({ transform }) => {
    const current = session.current
    if (!current) {
      return transform
    }
    const scrolled =
      (current.scroller?.scrollTop ?? current.scrollTop0) - current.scrollTop0
    const target =
      Math.round((current.originPx + transform.y + scrolled) / current.stepPx) *
      current.stepPx
    return {
      ...transform,
      x: current.kind === "resize" ? 0 : transform.x,
      y: target - current.originPx - scrolled,
    }
  }, [])

  const modifiers = useMemo(
    () => [restrictToFirstScrollableAncestor, snapModifier],
    [snapModifier]
  )

  const autoScroll = useMemo<AutoScrollOptions>(
    () => ({
      // Only the grid's own scroller, and only vertically.
      threshold: { x: 0, y: 0.15 },
      acceleration: 10,
      canScroll: (element) => element === scrollerRef.current,
    }),
    [scrollerRef]
  )

  const originRect = (current: Session) => {
    const rect = current.node?.getBoundingClientRect()
    return rect ? { left: rect.left, top: rect.top } : null
  }

  const settle = (place: Resolved, delay: number) => {
    setDrag((previous) =>
      previous ? { ...previous, ...place, phase: "landing" } : previous
    )
    clearTimeout(timer.current)
    timer.current = setTimeout(finish, delay)
  }

  const onDragStart: DndContextProps["onDragStart"] = ({
    active,
    activatorEvent,
  }) => {
    const grid = gridRef.current
    const id = String(active.id)
    const kind = id.startsWith(RESIZE_PREFIX) ? "resize" : "move"
    const event = latest.current.eventsById.get(
      kind === "resize" ? id.slice(RESIZE_PREFIX.length) : id
    )
    // Both the block and its resize handle sit inside the block's element.
    const target = activatorEvent.target
    const node =
      target instanceof Element
        ? target.closest<HTMLElement>("[data-event-id]")
        : null
    if (!grid || !event || !node) {
      return
    }

    const dayKey = node.closest<HTMLElement>("[data-day]")?.dataset.day
    const grabIndex = Math.max(
      0,
      latest.current.days.findIndex((day) => toDateKey(day) === dayKey)
    )
    const placement = latest.current.columns[grabIndex]?.find(
      (candidate) => candidate.item.id === event.id
    )
    if (!placement) {
      return
    }

    const rect = grid.getBoundingClientRect()
    const perMinute = rect.height / MINUTES_PER_DAY
    const geometry: DragGeometry = {
      gridWidth: rect.width,
      gridHeight: rect.height,
      columns: latest.current.days.length,
      box: placementBox(placement),
      minutes: placement.height,
      overlap: placement.columns,
      color: event.calendar.color,
    }
    const edge =
      kind === "move"
        ? minutesOfDay(event.start)
        : differenceInMinutes(event.end, startOfDay(event.start))

    clearTimeout(timer.current)
    run.current += 1
    landing.current = null
    session.current = {
      kind,
      event,
      days: latest.current.days,
      grabIndex,
      perMinute,
      originPx: edge * perMinute,
      stepPx: SNAP_MINUTES * perMinute,
      scroller: scrollerRef.current,
      scrollTop0: scrollerRef.current?.scrollTop ?? 0,
      node: kind === "move" ? node : null,
      geometry,
    }
    // The swipe pager lets go of any touch that moves inside `[data-drag]`.
    grid.dataset.drag = kind
    setDrag({
      kind,
      event,
      start: event.start,
      end: event.end,
      dayIndex: grabIndex,
      phase: "active",
      geometry,
    })

    if ("touches" in activatorEvent && "vibrate" in navigator) {
      navigator.vibrate(10)
    }
  }

  const onDragMove: DndContextProps["onDragMove"] = ({ delta, over }) => {
    const current = session.current
    if (!current) {
      return
    }
    const place = resolveDrag(current, delta.y, over ? String(over.id) : null)
    setDrag((previous) =>
      previous && previous.phase === "active" && !samePlace(previous, place)
        ? { ...previous, ...place }
        : previous
    )
  }

  const land = (delta: number, overId: string | null, cancelled: boolean) => {
    const current = session.current
    session.current = null
    const grid = gridRef.current
    if (grid) {
      delete grid.dataset.drag
    }
    if (!current) {
      return
    }

    const original: Resolved = {
      start: current.event.start,
      end: current.event.end,
      dayIndex: current.grabIndex,
    }
    const place = cancelled ? original : resolveDrag(current, delta, overId)
    const changed =
      place.start.getTime() !== original.start.getTime() ||
      place.end.getTime() !== original.end.getTime()

    if (current.kind === "resize") {
      settle(place, RESIZE_SETTLE_MS)
    } else {
      let target = originRect(current)
      if (changed && grid) {
        const gridRect = grid.getBoundingClientRect()
        const slot = slotRect(
          current.geometry,
          place.dayIndex,
          minutesOfDay(place.start)
        )
        target = { left: gridRect.left + slot.x, top: gridRect.top + slot.y }
      }
      landing.current = target
      settle(place, LANDING_FALLBACK_MS)
    }

    if (changed) {
      latest.current.onCommit(current.event, place.start, place.end)
    }
  }

  const onDragEnd: DndContextProps["onDragEnd"] = ({ delta, over }) =>
    land(delta.y, over ? String(over.id) : null, false)

  const onDragCancel: DndContextProps["onDragCancel"] = () =>
    land(0, null, true)

  const dropAnimation = useMemo<DropAnimationFunction>(
    () =>
      async ({ dragOverlay, transform }) => {
        const target = landing.current
        const mine = run.current
        landing.current = null
        if (!target) {
          return
        }
        const node = dragOverlay.node
        const spring = springOr(reduce, LIFT_SPRING)
        // dnd-kit measures `dragOverlay.rect` at drop, already translated by
        // `transform`, so the landing translation adds the remaining offset.
        const from = `translate3d(${transform.x}px, ${transform.y}px, 0)`
        const to = `translate3d(${
          transform.x + target.left - dragOverlay.rect.left
        }px, ${transform.y + target.top - dragOverlay.rect.top}px, 0)`

        const runs = [animate(node, { transform: [from, to] }, spring)]
        const lift = node.querySelector<HTMLElement>("[data-lift]")
        const shadow = node.querySelector<HTMLElement>("[data-lift-shadow]")
        const chip = node.querySelector<HTMLElement>("[data-lift-chip]")
        if (lift && !reduce) {
          runs.push(animate(lift, { scale: 1, rotate: 0 }, spring))
        }
        if (shadow) {
          runs.push(animate(shadow, { opacity: 0 }, { duration: 0.22 }))
        }
        if (chip) {
          runs.push(animate(chip, { opacity: 0 }, { duration: 0.1 }))
        }
        await Promise.all(runs)
        if (run.current === mine) {
          finish()
        }
      },
    [reduce, finish]
  )

  const accessibility = useMemo<DndContextProps["accessibility"]>(() => {
    // The card's top edge, read back from the grid, is the time it is on.
    const describe = (
      active: Parameters<NonNullable<Announcements["onDragMove"]>>[0]["active"],
      overId: string | null
    ) => {
      const grid = gridRef.current
      const translated = active.rect.current.translated
      if (!grid || !translated) {
        return ""
      }
      const rect = grid.getBoundingClientRect()
      const minutes = clamp(
        snapMinutes(
          ((translated.top - rect.top) / rect.height) * MINUTES_PER_DAY
        ),
        0,
        MINUTES_PER_DAY - SNAP_MINUTES
      )
      const day = latest.current.days.find(
        (candidate) => dayDroppableId(candidate) === overId
      )
      const time = formatTime(atMinutes(new Date(), minutes))
      return day ? `${formatWeekdayShort(day)}, ${time}` : time
    }
    const title = (active: { data: { current?: Record<string, unknown> } }) => {
      const value: unknown = active.data.current?.title
      return typeof value === "string" ? value : "Evento"
    }

    return {
      screenReaderInstructions: {
        draggable:
          "Para mover o evento, pressione Espaço. Use as setas para cima e para baixo para mudar o horário de 15 em 15 minutos e as setas para os lados para trocar de dia. Pressione Espaço ou Enter para soltar, ou Esc para cancelar. Enter sozinho abre o evento.",
      },
      announcements: {
        onDragStart: ({ active }) =>
          String(active.id).startsWith(RESIZE_PREFIX)
            ? undefined
            : `${title(active)} levantado.`,
        onDragMove: ({ active, over }) =>
          String(active.id).startsWith(RESIZE_PREFIX)
            ? undefined
            : describe(active, over ? String(over.id) : null),
        onDragOver: () => undefined,
        onDragEnd: ({ active, over }) =>
          String(active.id).startsWith(RESIZE_PREFIX)
            ? undefined
            : `${title(active)} movido para ${describe(
                active,
                over ? String(over.id) : null
              )}.`,
        onDragCancel: ({ active }) =>
          `Movimento de ${title(active)} cancelado.`,
      },
    }
  }, [gridRef])

  return {
    drag,
    dndProps: {
      id: useId(),
      sensors,
      collisionDetection: collideByColumn,
      modifiers,
      autoScroll,
      accessibility,
      onDragStart,
      onDragMove,
      onDragEnd,
      onDragCancel,
    } satisfies DndContextProps,
    dropAnimation,
  }
}
