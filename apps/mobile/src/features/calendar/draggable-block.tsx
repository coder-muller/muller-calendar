import * as Haptics from "expo-haptics"
import { router } from "expo-router"
import { memo, useCallback, useLayoutEffect, useState } from "react"
import { Pressable, StyleSheet } from "react-native"
import { GestureDetector, usePanGesture } from "react-native-gesture-handler"
import Animated, {
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated"
import { scheduleOnRN } from "react-native-worklets"
import { formatTime } from "web/calendar/dates"

import { Txt } from "@/components/txt"
import { fonts, radius } from "@/theme/tokens"

import type { EventColor, VisibleEvent } from "./api"
import { HOUR_HEIGHT } from "./grid"

/** One step of a drag: 15 minutes. */
const STEP_MINUTES = 15
const STEP = (HOUR_HEIGHT * STEP_MINUTES) / 60
const SETTLE = { duration: 300, dampingRatio: 1 } as const
const LIFT_MS = 120

/**
 * An event of the hour grid. Tap opens it; hold (~0.3 s) lifts it, and it
 * then follows the finger in 15-minute steps (a tick on each step). Letting
 * go moves the event there; the block springs back if the move is cancelled
 * (a series' scope sheet) or lands where it started. Everything that moves
 * runs on the UI thread; a new hold can catch a block still settling.
 */
export const DraggableBlock = memo(function DraggableBlock({
  event,
  color,
  top,
  left,
  width,
  height,
  onDragging,
  onMove,
}: {
  event: VisibleEvent
  color: EventColor
  top: number
  left: number
  width: number
  height: number
  onDragging: (dragging: boolean) => void
  onMove: (event: VisibleEvent, minutes: number) => Promise<boolean>
}) {
  const reduced = useReducedMotion()
  const offset = useSharedValue(0)
  const lifted = useSharedValue(0)
  // The time the block would land on, shown while it is held (one render
  // per 15-minute step, not per frame).
  const [steps, setSteps] = useState(0)
  const movable = event.canEdit && !event.allDay
  const roomy = height > 40

  const tick = useCallback((next: number) => {
    setSteps(next)
    void Haptics.selectionAsync()
  }, [])
  const lift = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
    onDragging(true)
  }, [onDragging])

  const drop = useCallback(
    async (count: number) => {
      onDragging(false)
      const moved = count !== 0 && (await onMove(event, count * STEP_MINUTES))
      // Landed: the offset stays until the block re-renders at its new `top`
      // (the effect below), so it never flashes back to where it was.
      if (!moved) offset.set(withSpring(0, SETTLE))
      lifted.set(withTiming(0, { duration: LIFT_MS }))
      setSteps(0)
    },
    [event, lifted, offset, onDragging, onMove]
  )

  // The new time arrived from the cache: drop the offset in the same commit.
  useLayoutEffect(() => {
    offset.set(0)
  }, [top, offset])

  // A tick on each 15-minute step crossed, never per frame.
  useAnimatedReaction(
    () => Math.round(offset.get() / STEP),
    (current, previous) => {
      if (previous !== null && current !== previous && lifted.get() > 0) {
        scheduleOnRN(tick, current)
      }
    }
  )

  const pan = usePanGesture({
    enabled: movable,
    activateAfterLongPress: 320,
    onActivate: () => {
      "worklet"
      lifted.set(withTiming(1, { duration: LIFT_MS }))
      scheduleOnRN(lift)
    },
    onUpdate: (e) => {
      "worklet"
      // 1:1 with the finger, snapped to the step the block would land on.
      offset.set(Math.round(e.translationY / STEP) * STEP)
    },
    onDeactivate: () => {
      "worklet"
      scheduleOnRN(drop, Math.round(offset.get() / STEP))
    },
  })

  const style = useAnimatedStyle(() => ({
    transform: [
      { translateY: offset.get() },
      { scale: reduced ? 1 : 1 + lifted.get() * 0.03 },
    ],
    shadowOpacity: lifted.get() * 0.18,
    zIndex: lifted.get() > 0 ? 10 : 1,
  }))

  const shift = steps * STEP_MINUTES * 60_000
  const shownStart = new Date(event.start.getTime() + shift)
  const shownEnd = new Date(event.end.getTime() + shift)

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        style={[styles.block, { top, left, width, height }, style]}
      >
        <Pressable
          style={[
            styles.fill,
            { backgroundColor: color.soft, borderLeftColor: color.solid },
          ]}
          onPress={() =>
            router.push({ pathname: "/event/[id]", params: { id: event.id } })
          }
          accessibilityRole="button"
          accessibilityLabel={`${event.title}, ${formatTime(event.start)} a ${formatTime(event.end)}`}
          accessibilityHint={
            movable
              ? "Toque e segure para arrastar para outro horário"
              : undefined
          }
        >
          <Txt
            variant="footnote"
            numberOfLines={roomy ? 2 : 1}
            style={styles.title}
          >
            {event.title || "(sem título)"}
          </Txt>
          {roomy || steps !== 0 ? (
            <Txt variant="caption" tone="muted" tabular numberOfLines={1}>
              {formatTime(shownStart)} – {formatTime(shownEnd)}
            </Txt>
          ) : null}
        </Pressable>
      </Animated.View>
    </GestureDetector>
  )
})

const styles = StyleSheet.create({
  // The shadow lives outside the clipped card, or iOS would cut it off.
  block: {
    position: "absolute",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowRadius: 12,
  },
  fill: {
    flex: 1,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: radius.sm,
    borderCurve: "continuous",
    borderLeftWidth: 3,
    overflow: "hidden",
  },
  title: { fontFamily: fonts.sansSemibold },
})
