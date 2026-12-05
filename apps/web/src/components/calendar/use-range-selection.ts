import { useCallback, useEffect, useRef, useState } from "react"
import type { FocusEvent, PointerEvent, RefObject } from "react"

import {
  containedIn,
  dayFromElement,
  exceedsSlop,
} from "@/components/calendar/mini-month-range"
import { isSameDay } from "@/lib/calendar/dates"

/** Who is choosing the period: it changes what Escape and blur must undo. */
type SelectionSource = "pointer" | "touch" | "keyboard"

/** Inclusive days, `origin` where the press landed, `current` where it is now. */
export type DragSelection = {
  origin: Date
  current: Date
  source: SelectionSource
}

/** `TouchEvent` itself does not exist everywhere (desktop Safari, Firefox). */
function isTouchEvent(event: Event): event is TouchEvent {
  return "changedTouches" in event
}

/** A finger held this long, without wandering, starts a selection. */
const LONG_PRESS_MS = 300
/** How far a finger may drift during that time before it is a scroll. */
const LONG_PRESS_SLOP = 8
/** A mouse must travel this far (px) from its press before it is a drag. */
const DRAG_SLOP = 4
/** The click a release leaves behind is ignored for this long. */
const CLICK_GUARD_MS = 400

/**
 * Choosing a period by dragging over the days of a grid (cells carry
 * `data-cell="yyyy-mm-dd"`). Three ways in, one state:
 *
 * - Mouse and pen: a press on a day only records where it began, so a plain
 *   click is untouched. Once the pointer is over another cell the selection
 *   starts and the grid captures the pointer, so the drag keeps going outside
 *   the grid (it then just keeps the last cell). Release commits.
 * - Touch: a long press that does not wander starts it, then the finger
 *   drags. Touch Events, not Pointer Events: React's touchmove is passive and
 *   could not stop the drawer or the page from scrolling under the finger.
 * - Keyboard: the component calls `extend` (Shift+Arrow) and `commitKeyboard`.
 *
 * Escape, a cancelled pointer, a lost capture and the window losing focus all
 * undo it. Nothing here re-renders per move: state only changes when the
 * pointer enters another cell.
 */
export function useRangeSelection({
  gridRef,
  enabled,
  onCommit,
}: {
  gridRef: RefObject<HTMLElement | null>
  enabled: boolean
  /** Inclusive days, `from` is where it began (so it may be after `to`). */
  onCommit: (from: Date, to: Date, source: SelectionSource) => void
}) {
  const [selection, setSelection] = useState<DragSelection | null>(null)
  // The handlers below outlive a render: they read these, not the state.
  const selectionRef = useRef<DragSelection | null>(null)
  const pressRef = useRef<{
    id: number
    origin: Date
    x: number
    y: number
  } | null>(null)
  // Removes the window listeners that watch the press for its end.
  const pressWatchRef = useRef<(() => void) | null>(null)
  const resetTouchRef = useRef<() => void>(() => {})
  const suppressRef = useRef(false)
  const suppressTimer = useRef(0)
  const onCommitRef = useRef(onCommit)
  useEffect(() => {
    onCommitRef.current = onCommit
  })

  const update = useCallback((next: DragSelection | null) => {
    selectionRef.current = next
    setSelection(next)
  }, [])

  const releaseCapture = useCallback(
    (pointerId: number) => {
      try {
        const grid = gridRef.current
        if (grid?.hasPointerCapture(pointerId)) {
          grid.releasePointerCapture(pointerId)
        }
      } catch {
        // The pointer is already gone: nothing is captured.
      }
    },
    [gridRef]
  )

  /** The click that follows a commit must not also pick a single day. */
  const guardClick = useCallback(() => {
    suppressRef.current = true
    window.clearTimeout(suppressTimer.current)
    suppressTimer.current = window.setTimeout(() => {
      suppressRef.current = false
    }, CLICK_GUARD_MS)
  }, [])

  /** A new gesture begins: the last one's click guard no longer applies. */
  const releaseGuard = useCallback(() => {
    suppressRef.current = false
    window.clearTimeout(suppressTimer.current)
  }, [])

  /** The press is over (or never was one): forget it, let go of the pointer. */
  const endPress = useCallback(() => {
    const press = pressRef.current
    pressRef.current = null
    pressWatchRef.current?.()
    pressWatchRef.current = null
    if (press) releaseCapture(press.id)
  }, [releaseCapture])

  const cancel = useCallback(() => {
    endPress()
    resetTouchRef.current()
    if (selectionRef.current) update(null)
  }, [endPress, update])

  const commit = useCallback(() => {
    const current = selectionRef.current
    if (!current) return
    endPress()
    guardClick()
    update(null)
    onCommitRef.current(current.origin, current.current, current.source)
  }, [endPress, guardClick, update])

  /**
   * A mouse press is watched on the window until it ends, wherever that is:
   * released outside the grid, or the page stealing the pointerup, must not
   * leave the press (and its origin) alive for the next one.
   */
  const watchPress = useCallback(
    (id: number) => {
      function onUp(event: globalThis.PointerEvent) {
        if (event.pointerId !== id) return
        if (selectionRef.current?.source === "pointer") commit()
        else endPress()
      }
      function onCancel(event: globalThis.PointerEvent) {
        if (event.pointerId === id) cancel()
      }
      window.addEventListener("pointerup", onUp, true)
      window.addEventListener("pointercancel", onCancel, true)
      pressWatchRef.current = () => {
        window.removeEventListener("pointerup", onUp, true)
        window.removeEventListener("pointercancel", onCancel, true)
      }
    },
    [cancel, commit, endPress]
  )

  const cellAt = useCallback(
    (x: number, y: number): Date | null => {
      const grid = gridRef.current
      return grid
        ? dayFromElement(document.elementFromPoint(x, y), containedIn(grid))
        : null
    },
    [gridRef]
  )

  // Escape, losing the window, or a press elsewhere (for a keyboard
  // selection) ends it. Only listening while there is something to end.
  const active = selection !== null
  useEffect(() => {
    if (!active) return undefined
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return
      // Claimed: a popover or the drawer must not also close on this Escape.
      event.preventDefault()
      event.stopPropagation()
      cancel()
    }
    function onPressElsewhere() {
      if (selectionRef.current?.source === "keyboard") cancel()
    }
    window.addEventListener("keydown", onKeyDown, true)
    window.addEventListener("pointerdown", onPressElsewhere, true)
    window.addEventListener("blur", cancel)
    return () => {
      window.removeEventListener("keydown", onKeyDown, true)
      window.removeEventListener("pointerdown", onPressElsewhere, true)
      window.removeEventListener("blur", cancel)
    }
  }, [active, cancel])

  // A grid that goes away (or turns the feature off) mid-gesture lets go.
  useEffect(() => {
    if (!enabled) cancel()
  }, [enabled, cancel])
  useEffect(
    () => () => {
      window.clearTimeout(suppressTimer.current)
      endPress()
    },
    [endPress]
  )

  // Touch. Native listeners, because the move must be cancelable. The
  // gesture lives in a ref, not in this effect's closure: a re-render (the
  // long press itself causes one) must never lose a finger that is down.
  // Moves and the end are heard on the element the finger landed on, which
  // keeps receiving them even if React replaces it under the finger.
  const touchRef = useRef<{
    id: number
    x: number
    y: number
    origin: Date
    selecting: boolean
    timer: number
    on: EventTarget | null
  } | null>(null)

  useEffect(() => {
    const grid = gridRef.current
    if (!grid || !enabled) return undefined
    const root = grid

    function listen(on: EventTarget | null) {
      on?.addEventListener("touchmove", onTouchMove, {
        passive: false,
      })
      on?.addEventListener("touchend", onTouchEnd, {
        passive: false,
      })
      on?.addEventListener("touchcancel", reset)
    }
    function unlisten(on: EventTarget | null) {
      on?.removeEventListener("touchmove", onTouchMove)
      on?.removeEventListener("touchend", onTouchEnd)
      on?.removeEventListener("touchcancel", reset)
    }

    function reset() {
      const touch = touchRef.current
      touchRef.current = null
      if (!touch) return
      window.clearTimeout(touch.timer)
      unlisten(touch.on)
      if (touch.selecting && selectionRef.current?.source === "touch") {
        update(null)
      }
    }
    resetTouchRef.current = reset

    function find(list: TouchList): Touch | null {
      const touch = touchRef.current
      if (!touch) return null
      for (const item of Array.from(list)) {
        if (item.identifier === touch.id) return item
      }
      return null
    }

    function onTouchStart(event: TouchEvent) {
      releaseGuard()
      // A second finger (a pinch, a palm) is never a selection.
      if (event.touches.length !== 1) {
        reset()
        return
      }
      const first = event.touches[0]
      const origin = first
        ? dayFromElement(event.target, containedIn(root))
        : null
      if (!first || !origin) return

      reset()
      const touch = {
        id: first.identifier,
        x: first.clientX,
        y: first.clientY,
        origin,
        selecting: false,
        timer: 0,
        on: event.target,
      }
      touchRef.current = touch
      listen(touch.on)
      touch.timer = window.setTimeout(() => {
        if (touchRef.current !== touch) return
        touch.selecting = true
        navigator.vibrate?.(8)
        update({ origin, current: origin, source: "touch" })
      }, LONG_PRESS_MS)
    }

    function onTouchMove(event: Event) {
      if (!isTouchEvent(event)) return
      const touch = touchRef.current
      const point = find(event.changedTouches)
      if (!touch || !point) return

      if (!touch.selecting) {
        // Moved before the press was long enough: a scroll, let it be one.
        if (
          exceedsSlop(
            point.clientX - touch.x,
            point.clientY - touch.y,
            LONG_PRESS_SLOP
          )
        ) {
          reset()
        }
        return
      }

      // Nothing under the finger may scroll, and the drawer must not take
      // this horizontal drag as a swipe to close.
      if (event.cancelable) event.preventDefault()
      event.stopPropagation()
      const day = cellAt(point.clientX, point.clientY)
      const current = selectionRef.current
      if (day && current && !isSameDay(day, current.current)) {
        update({ ...current, current: day })
      }
    }

    function onTouchEnd(event: Event) {
      if (!isTouchEvent(event)) return
      const touch = touchRef.current
      if (!touch || !find(event.changedTouches)) return
      if (touch.selecting) {
        // Also stops the click the browser would synthesize after the lift.
        if (event.cancelable) event.preventDefault()
        event.stopPropagation()
        touchRef.current = null
        window.clearTimeout(touch.timer)
        unlisten(touch.on)
        commit()
        return
      }
      reset()
    }

    function onContextMenu(event: Event) {
      if (touchRef.current) event.preventDefault()
    }

    root.addEventListener("touchstart", onTouchStart, { passive: true })
    root.addEventListener("contextmenu", onContextMenu)
    return () => {
      reset()
      resetTouchRef.current = () => {}
      root.removeEventListener("touchstart", onTouchStart)
      root.removeEventListener("contextmenu", onContextMenu)
    }
  }, [enabled, gridRef, cellAt, commit, update, releaseGuard])

  function onPointerDown(event: PointerEvent<HTMLElement>) {
    releaseGuard()
    if (
      !enabled ||
      event.pointerType === "touch" ||
      !event.isPrimary ||
      event.button !== 0 ||
      // Shift+click is its own gesture: the click handler takes it.
      event.shiftKey
    ) {
      return
    }
    const origin = dayFromElement(
      event.target,
      containedIn(event.currentTarget)
    )
    if (!origin) return
    // A press that never saw its release must not hand its origin on.
    endPress()
    pressRef.current = {
      id: event.pointerId,
      origin,
      x: event.clientX,
      y: event.clientY,
    }
    watchPress(event.pointerId)
  }

  function onPointerMove(event: PointerEvent<HTMLElement>) {
    const press = pressRef.current
    if (!press || press.id !== event.pointerId) return
    // The button came up where we could not see it: do not keep dragging.
    if (event.buttons === 0) {
      cancel()
      return
    }

    const day = cellAt(event.clientX, event.clientY)
    const current = selectionRef.current

    if (!current) {
      // Still a click until the pointer has really moved, and is over
      // another day: a click that drifts over a cell edge stays a click.
      if (
        !day ||
        isSameDay(day, press.origin) ||
        !exceedsSlop(
          event.clientX - press.x,
          event.clientY - press.y,
          DRAG_SLOP
        )
      ) {
        return
      }
      try {
        event.currentTarget.setPointerCapture(event.pointerId)
      } catch {
        // Gone already; the move handlers still work while over the grid.
      }
      update({ origin: press.origin, current: day, source: "pointer" })
      return
    }

    if (day && !isSameDay(day, current.current)) {
      update({ ...current, current: day })
    }
  }

  function onLostPointerCapture(event: PointerEvent<HTMLElement>) {
    // After a normal release the press is already gone and this is a no-op.
    if (pressRef.current?.id === event.pointerId) cancel()
  }

  function onBlur(event: FocusEvent<HTMLElement>) {
    // Focus going somewhere else ends a keyboard selection. A null target is
    // the focused day being removed (a month change), which it must survive.
    const next = event.relatedTarget
    if (
      selectionRef.current?.source === "keyboard" &&
      next instanceof Node &&
      !event.currentTarget.contains(next)
    ) {
      cancel()
    }
  }

  return {
    selection,
    /** Keyboard: grow the pending period to `current`. */
    extend: (origin: Date, current: Date) =>
      update({ origin, current, source: "keyboard" }),
    /** Keyboard: Enter or Space. True when there was a period to commit. */
    commitKeyboard: () => {
      if (selectionRef.current?.source !== "keyboard") return false
      commit()
      return true
    },
    cancel,
    /** True for the click a commit leaves behind: ignore it. */
    consumeClick: () => suppressRef.current,
    /** Marks the click that follows (Space comes up as a click). */
    guardClick,
    gridProps: {
      onPointerDown,
      onPointerMove,
      onLostPointerCapture,
      onBlur,
    },
  }
}
