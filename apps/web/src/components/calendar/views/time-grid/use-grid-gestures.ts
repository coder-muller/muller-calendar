import { useEffect, useLayoutEffect, useRef, useState } from "react"
import type { RefObject } from "react"

import {
  addDays,
  addMinutes,
  atMinutes,
  differenceInMinutes,
  minutesOfDay,
  snapMinutes,
  startOfDay,
} from "@/lib/calendar/dates"
import type { VisibleEvent } from "@/lib/calendar/types"

import {
  ceilTo,
  clamp,
  DRAG_THRESHOLD,
  floorTo,
  LONG_PRESS_MS,
  MINUTES_PER_DAY,
  SNAP_MINUTES,
  TOUCH_SLOP,
} from "./geometry"

export type GesturePreview = {
  kind: "create" | "move" | "resize"
  start: Date
  end: Date
  /** The event being moved or resized. */
  eventId?: string
  /** Released and saving: the preview stays until the cache catches up. */
  committed?: boolean
}

type Session = {
  kind: "create" | "move" | "resize"
  pointerId: number
  pointerType: string
  startX: number
  startY: number
  x: number
  y: number
  active: boolean
  /** Create: the minute pressed and its column. */
  startMinute: number
  dayIndex: number
  /** Move/resize: the event and the column grabbed. */
  event?: VisibleEvent
  grabDay: number
  timer?: ReturnType<typeof setTimeout>
}

type Options = {
  gridRef: RefObject<HTMLDivElement | null>
  days: Date[]
  eventsById: ReadonlyMap<string, VisibleEvent>
  /** Opens the create sheet for a timed range. */
  onCreate: (start: Date, end: Date) => void
  /** Saves a moved or resized event; `settle` clears the preview. */
  onCommit: (
    event: VisibleEvent,
    start: Date,
    end: Date,
    settle: () => void
  ) => void
}

function samePreview(a: GesturePreview | null, b: GesturePreview | null) {
  if (!a || !b) {
    return a === b
  }
  return (
    a.kind === b.kind &&
    a.eventId === b.eventId &&
    a.committed === b.committed &&
    a.start.getTime() === b.start.getTime() &&
    a.end.getTime() === b.end.getTime()
  )
}

/**
 * Pointer gestures of the time grid, with no DOM per slot: everything is
 * computed from the pointer's y over the grid element.
 *
 * - empty space, mouse: press and drag draws a ghost (15 min snap), release
 *   opens the sheet; a plain click makes a 1 h event at the clicked half hour.
 * - empty space, touch: a tap (a `click`, so tapping to stop a fling never
 *   counts) does the same; a 400 ms long press takes the gesture over and
 *   drags the ghost. Before that the grid stays `pan-y`, so scrolling is the
 *   browser's; after it, `touchmove` is cancelled for the rest of the touch.
 * - event block, mouse/pen, editable only: drag to move (also across
 *   columns), drag the bottom edge to resize. 4 px separates click from drag;
 *   Escape cancels.
 *
 * React state changes only when the snapped range changes (every 15 minutes
 * of travel, not every pixel), and the pointer handlers coalesce into one
 * `requestAnimationFrame`.
 */
export function useGridGestures({
  gridRef,
  days,
  eventsById,
  onCreate,
  onCommit,
}: Options) {
  const [preview, setPreview] = useState<GesturePreview | null>(null)
  const latest = useRef({ days, eventsById, onCreate, onCommit })

  useLayoutEffect(() => {
    latest.current = { days, eventsById, onCreate, onCommit }
  })

  useEffect(() => {
    const grid = gridRef.current
    if (!grid) {
      return undefined
    }

    let session: Session | null = null
    let frame = 0
    let suppressClickUntil = 0

    const show = (next: GesturePreview | null) =>
      setPreview((current) => (samePreview(current, next) ? current : next))

    const minutesAt = (rect: DOMRect, y: number) =>
      clamp(
        ((y - rect.top) / rect.height) * MINUTES_PER_DAY,
        0,
        MINUTES_PER_DAY
      )

    const dayIndexAt = (rect: DOMRect, x: number) => {
      const count = latest.current.days.length
      return clamp(
        Math.floor(((x - rect.left) / rect.width) * count),
        0,
        count - 1
      )
    }

    /** 1 h from the clicked half hour. */
    const defaultRange = (day: Date, minute: number) => {
      const start = clamp(floorTo(minute, 30), 0, MINUTES_PER_DAY - 60)
      return { start: atMinutes(day, start), end: atMinutes(day, start + 60) }
    }

    const resolve = (current: Session): GesturePreview | null => {
      const rect = grid.getBoundingClientRect()
      const { days: visible } = latest.current

      if (current.kind === "create") {
        const day = visible[current.dayIndex]
        if (!day) {
          return null
        }
        const pressed = current.startMinute
        const here = minutesAt(rect, current.y)
        const lower = Math.min(pressed, here)
        const upper = Math.max(pressed, here)
        const start = Math.min(
          floorTo(lower, SNAP_MINUTES),
          MINUTES_PER_DAY - SNAP_MINUTES
        )
        const end = Math.min(
          Math.max(ceilTo(upper, SNAP_MINUTES), start + SNAP_MINUTES),
          MINUTES_PER_DAY
        )
        return {
          kind: "create",
          start: atMinutes(day, start),
          end: atMinutes(day, end),
        }
      }

      const event = current.event
      if (!event) {
        return null
      }
      const delta =
        ((current.y - current.startY) / rect.height) * MINUTES_PER_DAY

      if (current.kind === "move") {
        const target = clamp(
          snapMinutes(minutesOfDay(event.start) + delta),
          0,
          MINUTES_PER_DAY - SNAP_MINUTES
        )
        const dayShift = dayIndexAt(rect, current.x) - current.grabDay
        const start = atMinutes(
          addDays(startOfDay(event.start), dayShift),
          target
        )
        const end = new Date(
          start.getTime() + (event.end.getTime() - event.start.getTime())
        )
        return { kind: "move", eventId: event.id, start, end }
      }

      const origin = startOfDay(event.start)
      const startOffset = differenceInMinutes(event.start, origin)
      const endOffset = differenceInMinutes(event.end, origin)
      const target = clamp(
        snapMinutes(endOffset + delta),
        startOffset + SNAP_MINUTES,
        Math.min(
          Math.max(MINUTES_PER_DAY, endOffset),
          startOffset + MINUTES_PER_DAY - 1
        )
      )
      return {
        kind: "resize",
        eventId: event.id,
        start: event.start,
        end: addMinutes(origin, target),
      }
    }

    const flush = () => {
      frame = 0
      if (session?.active) {
        show(resolve(session))
      }
    }

    const schedule = () => {
      if (!frame) {
        frame = requestAnimationFrame(flush)
      }
    }

    const touchBlocker = (event: TouchEvent) => {
      // Only cancellable until the browser has started scrolling; the long
      // press guarantees it has not.
      if (session?.active && event.cancelable) {
        event.preventDefault()
      }
    }

    const end = () => {
      const finished = session
      session = null
      if (frame) {
        cancelAnimationFrame(frame)
        frame = 0
      }
      if (finished?.timer) {
        clearTimeout(finished.timer)
      }
      if (finished) {
        try {
          grid.releasePointerCapture(finished.pointerId)
        } catch {
          // Already released.
        }
      }
      delete grid.dataset.drag
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
      window.removeEventListener("pointercancel", onCancel)
      window.removeEventListener("keydown", onKeyDown)
      grid.removeEventListener("touchmove", touchBlocker)
      return finished
    }

    const activate = (current: Session) => {
      current.active = true
      grid.dataset.drag = current.kind
      try {
        grid.setPointerCapture(current.pointerId)
      } catch {
        // The pointer is already gone.
      }
    }

    function onMove(event: PointerEvent) {
      if (!session || event.pointerId !== session.pointerId) {
        return
      }
      session.x = event.clientX
      session.y = event.clientY

      if (!session.active) {
        const distance = Math.hypot(
          event.clientX - session.startX,
          event.clientY - session.startY
        )
        if (session.pointerType === "touch") {
          // Moved before the long press: it is a scroll, not ours.
          if (distance > TOUCH_SLOP) {
            end()
          }
          return
        }
        if (distance < DRAG_THRESHOLD) {
          return
        }
        activate(session)
      }
      schedule()
    }

    function onUp(event: PointerEvent) {
      if (!session || event.pointerId !== session.pointerId) {
        return
      }
      session.x = event.clientX
      session.y = event.clientY
      const wasActive = session.active
      const result = wasActive ? resolve(session) : null
      const finished = end()
      if (!finished || !wasActive) {
        return
      }

      // The click that follows a drag must not open or create anything.
      suppressClickUntil = performance.now() + 250

      if (!result) {
        show(null)
        return
      }
      if (finished.kind === "create") {
        show(null)
        latest.current.onCreate(result.start, result.end)
        return
      }

      const original = finished.event
      if (
        !original ||
        (result.start.getTime() === original.start.getTime() &&
          result.end.getTime() === original.end.getTime())
      ) {
        show(null)
        return
      }
      show({ ...result, committed: true })
      latest.current.onCommit(original, result.start, result.end, () =>
        show(null)
      )
    }

    function onCancel(event: PointerEvent) {
      if (session && event.pointerId === session.pointerId) {
        end()
        show(null)
      }
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || !session) {
        return
      }
      const wasActive = session.active
      end()
      show(null)
      if (wasActive) {
        // Swallow the click the release will still produce.
        suppressClickUntil = performance.now() + 1500
        window.addEventListener(
          "pointerup",
          () => {
            suppressClickUntil = performance.now() + 250
          },
          { once: true }
        )
      }
    }

    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0 || !event.isPrimary || session) {
        return
      }
      const target = event.target instanceof Element ? event.target : null
      if (!target) {
        return
      }
      const rect = grid.getBoundingClientRect()
      const base = {
        pointerId: event.pointerId,
        pointerType: event.pointerType,
        startX: event.clientX,
        startY: event.clientY,
        x: event.clientX,
        y: event.clientY,
        active: false,
        startMinute: minutesAt(rect, event.clientY),
        dayIndex: dayIndexAt(rect, event.clientX),
        grabDay: dayIndexAt(rect, event.clientX),
      }

      const block = target.closest("[data-event-id]")
      if (block instanceof HTMLElement) {
        // Touch keeps its plain tap (opens the event); moving is pointer-only.
        if (event.pointerType === "touch") {
          return
        }
        const found = latest.current.eventsById.get(block.dataset.eventId ?? "")
        if (!found?.canEdit) {
          return
        }
        session = {
          ...base,
          kind: target.closest("[data-resize]") ? "resize" : "move",
          event: found,
        }
      } else {
        session = { ...base, kind: "create" }
        if (event.pointerType === "touch") {
          const pending = session
          // Registered now, before the touch starts, so the browser knows the
          // listener may cancel scrolling once the long press fires.
          grid.addEventListener("touchmove", touchBlocker, { passive: false })
          pending.timer = setTimeout(() => {
            if (session !== pending) {
              return
            }
            activate(pending)
            if ("vibrate" in navigator) {
              navigator.vibrate(10)
            }
            show(resolve(pending))
          }, LONG_PRESS_MS)
        }
      }

      window.addEventListener("pointermove", onMove)
      window.addEventListener("pointerup", onUp)
      window.addEventListener("pointercancel", onCancel)
      window.addEventListener("keydown", onKeyDown)
    }

    const onClick = (event: MouseEvent) => {
      if (performance.now() < suppressClickUntil) {
        event.stopPropagation()
        event.preventDefault()
        return
      }
      const target = event.target instanceof Element ? event.target : null
      if (!target || target.closest("[data-event-id]")) {
        return
      }
      // A keyboard "click" has no position; creating is the toolbar's job.
      if (event.detail === 0) {
        return
      }
      const rect = grid.getBoundingClientRect()
      const day = latest.current.days[dayIndexAt(rect, event.clientX)]
      if (!day) {
        return
      }
      const range = defaultRange(day, minutesAt(rect, event.clientY))
      latest.current.onCreate(range.start, range.end)
    }

    const onContextMenu = (event: Event) => {
      // The long press must not open the system menu on top of the ghost.
      if (session?.pointerType === "touch") {
        event.preventDefault()
      }
    }

    grid.addEventListener("pointerdown", onPointerDown)
    grid.addEventListener("click", onClick, true)
    grid.addEventListener("contextmenu", onContextMenu)

    return () => {
      grid.removeEventListener("pointerdown", onPointerDown)
      grid.removeEventListener("click", onClick, true)
      grid.removeEventListener("contextmenu", onContextMenu)
      end()
    }
  }, [gridRef])

  return preview
}
