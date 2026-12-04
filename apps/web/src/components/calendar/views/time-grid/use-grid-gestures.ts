import { useEffect, useLayoutEffect, useRef, useState } from "react"
import type { RefObject } from "react"

import { atMinutes } from "@/lib/calendar/dates"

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

/** Event blocks are dnd-kit's; a "+N" opens its day: neither starts a create. */
const OWN_TARGETS = "[data-event-id], [data-overflow]"

export type CreatePreview = { start: Date; end: Date }

type Session = {
  pointerId: number
  pointerType: string
  startX: number
  startY: number
  x: number
  y: number
  active: boolean
  /** The minute pressed and its column. */
  startMinute: number
  dayIndex: number
  timer?: ReturnType<typeof setTimeout>
}

type Options = {
  gridRef: RefObject<HTMLDivElement | null>
  days: Date[]
  /** Opens the create sheet for a timed range. */
  onCreate: (start: Date, end: Date) => void
  /** Off when there is no calendar to create in: the grid stays plain. */
  enabled?: boolean
}

function samePreview(a: CreatePreview | null, b: CreatePreview | null) {
  if (!a || !b) {
    return a === b
  }
  return (
    a.start.getTime() === b.start.getTime() &&
    a.end.getTime() === b.end.getTime()
  )
}

/**
 * Drag-to-create on the empty space of the time grid, with no DOM per slot:
 * everything is computed from the pointer's y over the grid element. (Moving
 * and resizing existing events is dnd-kit's, see `use-event-dnd`.)
 *
 * - mouse/pen: press and drag draws a ghost (15 min snap), release opens the
 *   sheet. A single click does nothing; a double click makes a 1 h event at
 *   the clicked half hour (Apple Calendar style), so the first click of the
 *   pair has nothing to flash.
 * - touch: a tap (a `click`, so tapping to stop a fling never counts) makes
 *   the same 1 h event; a 400 ms long press takes the gesture over and drags
 *   the ghost. Before that the grid stays `pan-y`, so scrolling is the
 *   browser's; after it, `touchmove` is cancelled for the rest of the touch.
 *
 * React state changes only when the snapped range changes (every 15 minutes
 * of travel, not every pixel), and pointer moves coalesce into one
 * `requestAnimationFrame`.
 */
export function useGridGestures({
  gridRef,
  days,
  onCreate,
  enabled = true,
}: Options) {
  const [preview, setPreview] = useState<CreatePreview | null>(null)
  const latest = useRef({ days, onCreate })

  useLayoutEffect(() => {
    latest.current = { days, onCreate }
  })

  useEffect(() => {
    const grid = gridRef.current
    if (!grid || !enabled) {
      return undefined
    }

    let session: Session | null = null
    let frame = 0
    let suppressClickUntil = 0
    let lastPointerType = "mouse"

    const show = (next: CreatePreview | null) =>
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
    const defaultRange = (event: MouseEvent) => {
      const rect = grid.getBoundingClientRect()
      const day = latest.current.days[dayIndexAt(rect, event.clientX)]
      if (!day) {
        return null
      }
      const start = clamp(
        floorTo(minutesAt(rect, event.clientY), 30),
        0,
        MINUTES_PER_DAY - 60
      )
      return { start: atMinutes(day, start), end: atMinutes(day, start + 60) }
    }

    const resolve = (current: Session): CreatePreview | null => {
      const rect = grid.getBoundingClientRect()
      const day = latest.current.days[current.dayIndex]
      if (!day) {
        return null
      }
      const here = minutesAt(rect, current.y)
      const lower = Math.min(current.startMinute, here)
      const upper = Math.max(current.startMinute, here)
      const start = Math.min(
        floorTo(lower, SNAP_MINUTES),
        MINUTES_PER_DAY - SNAP_MINUTES
      )
      const end = Math.min(
        Math.max(ceilTo(upper, SNAP_MINUTES), start + SNAP_MINUTES),
        MINUTES_PER_DAY
      )
      return { start: atMinutes(day, start), end: atMinutes(day, end) }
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
      grid.dataset.drag = "create"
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
      end()
      if (!wasActive) {
        return
      }

      // The click that follows a drag must not create anything.
      suppressClickUntil = performance.now() + 250
      show(null)
      if (result) {
        latest.current.onCreate(result.start, result.end)
      }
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
      lastPointerType = event.pointerType
      if (event.button !== 0 || !event.isPrimary || session) {
        return
      }
      const target = event.target instanceof Element ? event.target : null
      // Event blocks are dnd-kit's.
      if (!target || target.closest(OWN_TARGETS)) {
        return
      }
      const rect = grid.getBoundingClientRect()
      const current: Session = {
        pointerId: event.pointerId,
        pointerType: event.pointerType,
        startX: event.clientX,
        startY: event.clientY,
        x: event.clientX,
        y: event.clientY,
        active: false,
        startMinute: minutesAt(rect, event.clientY),
        dayIndex: dayIndexAt(rect, event.clientX),
      }
      session = current

      if (event.pointerType === "touch") {
        // Registered now, before the touch starts, so the browser knows the
        // listener may cancel scrolling once the long press fires.
        grid.addEventListener("touchmove", touchBlocker, { passive: false })
        current.timer = setTimeout(() => {
          if (session !== current) {
            return
          }
          activate(current)
          if ("vibrate" in navigator) {
            navigator.vibrate(10)
          }
          show(resolve(current))
        }, LONG_PRESS_MS)
      }

      window.addEventListener("pointermove", onMove)
      window.addEventListener("pointerup", onUp)
      window.addEventListener("pointercancel", onCancel)
      window.addEventListener("keydown", onKeyDown)
    }

    /** Only a touch tap creates on a single click. */
    const onClick = (event: MouseEvent) => {
      if (performance.now() < suppressClickUntil) {
        event.stopPropagation()
        event.preventDefault()
        return
      }
      const target = event.target instanceof Element ? event.target : null
      if (
        !target ||
        target.closest(OWN_TARGETS) ||
        lastPointerType !== "touch" ||
        // A keyboard "click" has no position; creating is the toolbar's job.
        event.detail === 0
      ) {
        return
      }
      const range = defaultRange(event)
      if (range) {
        latest.current.onCreate(range.start, range.end)
      }
    }

    /** Mouse and pen: the second click of a pair creates. */
    const onDoubleClick = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null
      if (!target || target.closest(OWN_TARGETS)) {
        return
      }
      if (
        lastPointerType === "touch" ||
        performance.now() < suppressClickUntil
      ) {
        return
      }
      const range = defaultRange(event)
      if (range) {
        latest.current.onCreate(range.start, range.end)
      }
    }

    const onContextMenu = (event: Event) => {
      // The long press must not open the system menu on top of the ghost.
      if (session?.pointerType === "touch") {
        event.preventDefault()
      }
    }

    grid.addEventListener("pointerdown", onPointerDown)
    grid.addEventListener("click", onClick, true)
    grid.addEventListener("dblclick", onDoubleClick)
    grid.addEventListener("contextmenu", onContextMenu)

    return () => {
      grid.removeEventListener("pointerdown", onPointerDown)
      grid.removeEventListener("click", onClick, true)
      grid.removeEventListener("dblclick", onDoubleClick)
      grid.removeEventListener("contextmenu", onContextMenu)
      end()
      // `end` stops the gesture but not the drag-create ghost it left behind.
      setPreview(null)
    }
  }, [gridRef, enabled])

  return preview
}
