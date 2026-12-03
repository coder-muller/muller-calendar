import { cn } from "@workspace/ui/lib/utils"
import { useReducedMotion } from "motion/react"
import { useCallback, useEffect, useLayoutEffect, useRef } from "react"
import type { PointerEvent as ReactPointerEvent, ReactNode } from "react"

/** Movement before the gesture picks an axis, in px. */
const AXIS_LOCK_PX = 10
/** Past this share of the width the finger meets resistance. */
const RESIST_FROM = 0.4
const RESIST_FACTOR = 0.35
/** Release: far enough, or fast enough. */
const COMMIT_DISTANCE = 0.25
const COMMIT_VELOCITY = 0.4 // px/ms
const VELOCITY_WINDOW_MS = 100
const SNAP_BACK = "transform 280ms cubic-bezier(0.32, 0.72, 0, 1)"
const EXIT_EASE = "cubic-bezier(0.23, 1, 0.32, 1)"
/** If the new period never arrives (rejected navigation), come back anyway. */
const RESET_FALLBACK_MS = 700

type Sample = { time: number; x: number }

type Gesture = {
  pointerId: number
  startX: number
  startY: number
  /** Where the content was when the finger landed (non-zero when it was caught mid-flight). */
  originX: number
  /** Finger travel at the moment the axis locked, subtracted so nothing jumps. */
  slop: number
  width: number
  engaged: boolean
  samples: Sample[]
}

/** The pull follows the finger 1:1, then gets heavier past 40% of the width. */
function resist(distance: number, width: number): number {
  const limit = width * RESIST_FROM
  const abs = Math.abs(distance)
  if (abs <= limit) {
    return distance
  }
  return Math.sign(distance) * (limit + (abs - limit) * RESIST_FACTOR)
}

function currentTranslateX(element: HTMLElement): number {
  const transform = getComputedStyle(element).transform
  if (!transform || transform === "none") {
    return 0
  }
  return new DOMMatrixReadOnly(transform).m41
}

function velocityOf(samples: Sample[], now: number): number {
  const recent = samples.filter(
    (sample) => now - sample.time <= VELOCITY_WINDOW_MS
  )
  const first = recent[0]
  const last = recent[recent.length - 1]
  if (!first || !last || last.time === first.time) {
    return 0
  }
  return (last.x - first.x) / (last.time - first.time)
}

/**
 * Horizontal swipe between periods on touch. While the finger is down the
 * content moves with it, 1:1, written straight to `transform` (no React state
 * per move). On release a distance or a flick commits: the content leaves the
 * rest of the way, `onNavigate` fires and the new period slides in from the
 * matching side (the keyed content below owns that). Otherwise it eases back,
 * and can be caught again mid-flight.
 *
 * The surface is `touch-action: pan-y pinch-zoom`, so vertical scrolling stays
 * native; the gesture only engages once the move is clearly horizontal. A mouse
 * or pen never swipes (buttons and keys exist for it).
 *
 * `resetKey` is the key of the content: when it changes the pager drops its
 * off-screen state in the same frame the new period mounts.
 */
export function SwipePager({
  onNavigate,
  resetKey,
  className,
  children,
}: {
  onNavigate: (direction: -1 | 1) => void
  resetKey: string
  className?: string
  children: ReactNode
}) {
  const reduced = useReducedMotion() ?? false
  const innerRef = useRef<HTMLDivElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const committing = useRef(false)
  const timers = useRef<number[]>([])
  const onNavigateRef = useRef(onNavigate)

  useEffect(() => {
    onNavigateRef.current = onNavigate
  }, [onNavigate])

  const clearTimers = useCallback(() => {
    for (const timer of timers.current) {
      window.clearTimeout(timer)
    }
    timers.current = []
  }, [])

  const reset = useCallback(() => {
    const inner = innerRef.current
    committing.current = false
    clearTimers()
    if (inner) {
      inner.style.transition = "none"
      inner.style.transform = ""
      inner.style.opacity = ""
    }
  }, [clearTimers])

  // The new period is mounted: bring the wrapper back before it paints.
  const lastKey = useRef(resetKey)
  useLayoutEffect(() => {
    if (lastKey.current !== resetKey) {
      lastKey.current = resetKey
      reset()
    }
  }, [resetKey, reset])

  useEffect(() => clearTimers, [clearTimers])

  const settleBack = useCallback(() => {
    const inner = innerRef.current
    if (!inner) {
      return
    }
    inner.style.transition = SNAP_BACK
    inner.style.transform = "translate3d(0, 0, 0)"
  }, [])

  const commit = useCallback(
    (direction: -1 | 1, width: number, from: number, velocity: number) => {
      const inner = innerRef.current
      committing.current = true
      if (!inner) {
        onNavigateRef.current(direction)
        return
      }
      const target = -direction * width
      const speed = Math.max(Math.abs(velocity), 1.2)
      const duration = Math.min(
        Math.max(Math.abs(target - from) / speed, 120),
        220
      )
      inner.style.transition = `transform ${duration}ms ${EXIT_EASE}, opacity ${duration}ms ${EXIT_EASE}`
      inner.style.transform = `translate3d(${target}px, 0, 0)`
      inner.style.opacity = "0"
      timers.current.push(
        window.setTimeout(() => {
          onNavigateRef.current(direction)
          timers.current.push(window.setTimeout(reset, RESET_FALLBACK_MS))
        }, duration)
      )
    },
    [reset]
  )

  const onPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const inner = innerRef.current
      const target = event.target
      if (
        !(target instanceof Element) ||
        !inner ||
        event.pointerType === "mouse" ||
        event.pointerType === "pen" ||
        !event.isPrimary ||
        committing.current ||
        !event.currentTarget.contains(target) ||
        target.closest("[data-swipe-ignore]") ||
        // An event drag (or a create gesture) is already on.
        event.currentTarget.querySelector("[data-drag]")
      ) {
        return
      }

      // Caught mid-flight: continue from where it is, not from zero.
      const originX = reduced ? 0 : currentTranslateX(inner)
      if (originX !== 0) {
        inner.style.transition = "none"
        inner.style.transform = `translate3d(${originX}px, 0, 0)`
      }

      gesture.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        originX,
        slop: 0,
        width: event.currentTarget.clientWidth,
        engaged: false,
        samples: [{ time: event.timeStamp, x: event.clientX }],
      }
    },
    [reduced]
  )

  const onPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const state = gesture.current
      const inner = innerRef.current
      if (!state || !inner || event.pointerId !== state.pointerId) {
        return
      }

      const dx = event.clientX - state.startX
      const dy = event.clientY - state.startY

      // A long press in the time grid took this touch over (drag to create):
      // the grid marks itself with `data-drag`, and the swipe lets go.
      const target = event.target
      if (
        !state.engaged &&
        target instanceof Element &&
        target.closest("[data-drag]")
      ) {
        gesture.current = null
        return
      }

      if (!state.engaged) {
        if (Math.abs(dy) > AXIS_LOCK_PX && Math.abs(dy) >= Math.abs(dx)) {
          // Vertical: the browser scrolls, this gesture is not ours.
          gesture.current = null
          if (state.originX !== 0) {
            settleBack()
          }
          return
        }
        if (Math.abs(dx) <= AXIS_LOCK_PX || Math.abs(dx) <= Math.abs(dy)) {
          return
        }
        state.engaged = true
        state.slop = dx
        event.currentTarget.setPointerCapture(event.pointerId)
      }

      state.samples.push({ time: event.timeStamp, x: event.clientX })
      if (state.samples.length > 8) {
        state.samples.shift()
      }

      if (!reduced) {
        const x = resist(state.originX + dx - state.slop, state.width)
        inner.style.transition = "none"
        inner.style.transform = `translate3d(${x}px, 0, 0)`
      }
    },
    [reduced, settleBack]
  )

  const finish = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
      const state = gesture.current
      if (!state || event.pointerId !== state.pointerId) {
        return
      }
      gesture.current = null
      if (!state.engaged) {
        if (state.originX !== 0) {
          settleBack()
        }
        return
      }
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId)
      }

      const travelled = event.clientX - state.startX - state.slop
      const velocity = cancelled
        ? 0
        : velocityOf(state.samples, event.timeStamp)
      const farEnough = Math.abs(travelled) > state.width * COMMIT_DISTANCE
      const fastEnough =
        Math.abs(velocity) > COMMIT_VELOCITY &&
        Math.sign(velocity) === Math.sign(travelled)

      if (cancelled || !(farEnough || fastEnough) || travelled === 0) {
        settleBack()
        return
      }

      const direction = travelled < 0 ? 1 : -1
      if (reduced) {
        onNavigateRef.current(direction)
        return
      }
      const from = resist(state.originX + travelled, state.width)
      commit(direction, state.width, from, velocity)
    },
    [commit, reduced, settleBack]
  )

  return (
    <div
      className={cn("touch-pan-y touch-pinch-zoom", className)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(event) => finish(event, false)}
      onPointerCancel={(event) => finish(event, true)}
    >
      <div ref={innerRef} className="flex min-h-0 flex-1 flex-col">
        {children}
      </div>
    </div>
  )
}
