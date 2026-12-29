import * as Haptics from "expo-haptics"
import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react"
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native"
import { GestureDetector, usePanGesture } from "react-native-gesture-handler"
import Animated, {
  Easing,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated"
import { scheduleOnRN } from "react-native-worklets"
import {
  addDays,
  isSameDay,
  isSameMonth,
  startOfDay,
  startOfMonth,
  startOfWeek,
  toDateKey,
} from "web/calendar/dates"

import { Txt } from "@/components/txt"
import { radius } from "@/theme/tokens"
import { useTextScale } from "@/theme/use-text-scale"
import { useTheme } from "@/theme/use-theme"

const ROW = 52
const ROWS = 6
/** Travel between the month (0) and its selected week (1). */
const TRAVEL = ROW * (ROWS - 1)
const SNAP = { duration: 320, dampingRatio: 0.9 } as const
const SETTLE = { duration: 300, dampingRatio: 1 } as const
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1)
const WEEKDAYS = ["D", "S", "T", "Q", "Q", "S", "S"]
const WEEKDAY_NAMES = [
  "domingo",
  "segunda",
  "terça",
  "quarta",
  "quinta",
  "sexta",
  "sábado",
]

function rubber(value: number, min: number, max: number) {
  "worklet"
  if (value < min) return min - (min - value) * 0.35
  if (value > max) return max + (value - max) * 0.35
  return value
}

const dayLabel = new Intl.DateTimeFormat("pt-BR", {
  weekday: "long",
  day: "numeric",
  month: "long",
})

type Dots = (day: Date) => string[]

const Row = memo(function Row({
  week,
  row,
  month,
  selected,
  today,
  dotsFor,
  onSelect,
  progress,
  selectedRow,
}: {
  week: Date
  row: number
  month: Date
  selected: Date
  today: Date
  dotsFor: Dots
  onSelect: (day: Date) => void
  progress: SharedValue<number>
  selectedRow: SharedValue<number>
}) {
  const { colors } = useTheme()
  // Every row but the selected week fades as the month folds into it.
  const fade = useAnimatedStyle(() => ({
    opacity:
      selectedRow.get() === row
        ? 1
        : interpolate(progress.get(), [0, 0.6], [1, 0], "clamp"),
  }))

  return (
    <Animated.View style={[styles.row, fade]}>
      {Array.from({ length: 7 }, (_, i) => {
        const day = addDays(week, i)
        const inMonth = isSameMonth(day, month)
        const isSelected = isSameDay(day, selected)
        const isToday = isSameDay(day, today)
        const dots = dotsFor(day)
        return (
          <Pressable
            key={toDateKey(day)}
            style={styles.cell}
            onPress={() => onSelect(day)}
            accessibilityRole="button"
            accessibilityState={{ selected: isSelected }}
            accessibilityLabel={`${dayLabel.format(day)}${isToday ? ", hoje" : ""}${
              dots.length
                ? `, ${dots.length === 3 ? "3 ou mais" : dots.length} eventos`
                : ""
            }`}
          >
            <View
              style={[
                styles.number,
                isSelected && {
                  backgroundColor: isToday ? colors.now : colors.primary,
                },
              ]}
            >
              <Txt
                variant="callout"
                tabular
                style={{
                  color: isSelected
                    ? isToday
                      ? "#ffffff"
                      : colors.primaryForeground
                    : isToday
                      ? colors.now
                      : inMonth
                        ? colors.foreground
                        : colors.ring,
                }}
              >
                {day.getDate()}
              </Txt>
            </View>
            <View style={styles.dots}>
              {dots.map((color, index) => (
                <View
                  // The dots are a fixed little strip: position is identity.
                  // oxlint-disable-next-line react/no-array-index-key
                  key={index}
                  style={[styles.dot, { backgroundColor: color }]}
                />
              ))}
            </View>
          </Pressable>
        )
      })}
    </Animated.View>
  )
})

export type FoldControls = {
  /** Folds on the first drag of the list; unfolds on a pull past its top. */
  scrollHandler: ReturnType<typeof useAnimatedScrollHandler>
}

/**
 * The month that folds into its selected week (the home screen's "C").
 *
 * - Dragging the grid or the panel's handle folds and unfolds it, following
 *   the finger 1:1 and settling with the release velocity (a flick decides).
 *   Every animation can be caught mid-flight.
 * - Scrolling the day's list folds it; pulling the list down at its top
 *   unfolds it.
 * - Swiping sideways turns the month (unfolded) or the week (folded): the
 *   page follows the finger, leaves the way it was thrown, and the next one
 *   comes in from the other side.
 */
export function MonthFold({
  today,
  selected,
  onSelect,
  dotsFor,
  panelHeader,
  children,
}: {
  /** Local midnight of today (from the app clock, so it moves at midnight). */
  today: Date
  selected: Date
  onSelect: (day: Date) => void
  dotsFor: Dots
  panelHeader: ReactNode
  children: (controls: FoldControls) => ReactNode
}) {
  const { colors } = useTheme()
  const { width } = useWindowDimensions()
  const reduced = useReducedMotion()
  const weekdayRow = Math.round(WEEKDAY_ROW * useTextScale())
  const [height, setHeight] = useState(0)

  const month = startOfMonth(selected)
  const first = startOfWeek(month)
  const weeks = Array.from({ length: ROWS }, (_, i) => addDays(first, i * 7))
  const selRow = Math.min(
    ROWS - 1,
    Math.max(
      0,
      Math.floor(
        (startOfDay(selected).getTime() - first.getTime() + 12 * 3_600_000) /
          (7 * 86_400_000)
      )
    )
  )

  const progress = useSharedValue(0)
  const folded = useSharedValue<0 | 1>(0)
  const [isFolded, setIsFolded] = useState(false)
  const selectedRow = useSharedValue(selRow)
  useEffect(() => {
    selectedRow.set(selRow)
  }, [selRow, selectedRow])

  const commitFold = useCallback((value: boolean) => {
    setIsFolded(value)
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
  }, [])

  const settle = (target: 0 | 1, velocity: number) => {
    "worklet"
    const changed = folded.get() !== target
    folded.set(target)
    progress.set(
      reduced
        ? withTiming(target, { duration: 180, easing: EASE_OUT })
        : withSpring(target, { ...SNAP, velocity: -velocity / TRAVEL })
    )
    if (changed) scheduleOnRN(commitFold, target === 1)
  }

  // ── Paging (sideways) ────────────────────────────────────────────────
  const slide = useSharedValue(0)
  const pageKey = isFolded ? toDateKey(startOfWeek(selected)) : toDateKey(month)
  const previousPage = useRef({ key: pageKey, time: selected.getTime() })
  const thrown = useRef<1 | -1 | 0>(0)

  // A new page (by swipe, tap on another month's day, or "Hoje") comes in
  // from the side it lies on.
  useEffect(() => {
    const before = previousPage.current
    previousPage.current = { key: pageKey, time: selected.getTime() }
    if (before.key === pageKey) return
    const direction =
      thrown.current || (selected.getTime() > before.time ? 1 : -1)
    thrown.current = 0
    if (reduced) {
      slide.set(0)
      return
    }
    slide.set(
      withSequence(
        withTiming(direction * width * 0.3, { duration: 0 }),
        withSpring(0, SETTLE)
      )
    )
  }, [pageKey, selected, reduced, slide, width])

  const shift = useCallback(
    (direction: 1 | -1, isWeek: boolean) => {
      thrown.current = direction
      void Haptics.selectionAsync()
      if (isWeek) {
        onSelect(addDays(selected, direction * 7))
        return
      }
      const next = startOfMonth(
        addDays(startOfMonth(selected), direction === 1 ? 32 : -1)
      )
      onSelect(isSameMonth(next, today) ? today : next)
    },
    [onSelect, selected, today]
  )

  // One pan for both axes: the first clear direction owns the gesture.
  const start = useSharedValue(0)
  const startSlide = useSharedValue(0)
  const axis = useSharedValue<0 | 1 | 2>(0)
  const panConfig = {
    activeOffsetX: [-14, 14] as [number, number],
    activeOffsetY: [-10, 10] as [number, number],
    onActivate: (e: { translationX: number; translationY: number }) => {
      "worklet"
      axis.set(Math.abs(e.translationX) > Math.abs(e.translationY) ? 1 : 2)
      start.set(progress.get())
      startSlide.set(slide.get())
    },
    onUpdate: (e: { translationX: number; translationY: number }) => {
      "worklet"
      if (axis.get() === 2) {
        progress.set(rubber(start.get() - e.translationY / TRAVEL, 0, 1))
      } else if (axis.get() === 1) {
        slide.set(startSlide.get() + e.translationX)
      }
    },
    onDeactivate: (e: {
      translationX: number
      translationY: number
      velocityX: number
      velocityY: number
    }) => {
      "worklet"
      if (axis.get() === 2) {
        const target =
          Math.abs(e.velocityY) > 400
            ? e.velocityY < 0
              ? 1
              : 0
            : progress.get() > 0.5
              ? 1
              : 0
        settle(target, e.velocityY)
      } else if (axis.get() === 1) {
        const offset = slide.get()
        const flung =
          Math.abs(e.velocityX) > 500 &&
          Math.sign(e.velocityX) === Math.sign(offset)
        if (Math.abs(offset) > width * 0.22 || flung) {
          const direction: 1 | -1 = offset < 0 ? 1 : -1
          const isWeek = folded.get() === 1
          slide.set(
            withTiming(
              -direction * width,
              { duration: 160, easing: EASE_OUT },
              (finished) => {
                if (finished) scheduleOnRN(shift, direction, isWeek)
              }
            )
          )
        } else {
          slide.set(withSpring(0, { ...SETTLE, velocity: e.velocityX }))
        }
      }
      axis.set(0)
    },
  }
  // A gesture instance belongs to one detector: grid and handle get one each.
  const gridPan = usePanGesture(panConfig)
  const handlePan = usePanGesture(panConfig)

  const scrollHandler = useAnimatedScrollHandler({
    onBeginDrag: () => {
      if (folded.get() === 0) settle(1, 0)
    },
    onEndDrag: (e) => {
      if (folded.get() === 1 && e.contentOffset.y < -56) settle(0, 0)
    },
  })

  const gridStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: slide.get() },
      { translateY: -progress.get() * selectedRow.get() * ROW },
    ],
    opacity: interpolate(Math.abs(slide.get()), [0, width], [1, 0.2], "clamp"),
  }))
  const panelStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -progress.get() * TRAVEL }],
  }))

  return (
    <View
      style={styles.flex}
      onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
    >
      <View
        style={[styles.weekdays, { height: weekdayRow }]}
        accessible={false}
      >
        {WEEKDAYS.map((letter, i) => (
          <Txt
            key={WEEKDAY_NAMES[i]}
            variant="caption"
            tone="muted"
            style={styles.weekday}
            accessibilityLabel={WEEKDAY_NAMES[i]}
          >
            {letter}
          </Txt>
        ))}
      </View>
      <GestureDetector gesture={gridPan}>
        <View style={styles.gridClip}>
          <Animated.View style={gridStyle}>
            {weeks.map((week, index) => (
              <Row
                key={week.getTime()}
                week={week}
                row={index}
                month={month}
                selected={selected}
                today={today}
                dotsFor={dotsFor}
                onSelect={onSelect}
                progress={progress}
                selectedRow={selectedRow}
              />
            ))}
          </Animated.View>
        </View>
      </GestureDetector>
      <Animated.View
        style={[
          styles.panel,
          {
            top: ROW * ROWS + weekdayRow,
            height: Math.max(0, height - ROW - weekdayRow),
            backgroundColor: colors.card,
            borderColor: colors.border,
          },
          panelStyle,
        ]}
      >
        <GestureDetector gesture={handlePan}>
          <View style={styles.handleArea}>
            <View style={[styles.grabber, { backgroundColor: colors.input }]} />
            {panelHeader}
          </View>
        </GestureDetector>
        {children({ scrollHandler })}
      </Animated.View>
    </View>
  )
}

const WEEKDAY_ROW = 22

const styles = StyleSheet.create({
  flex: { flex: 1 },
  weekdays: { flexDirection: "row", paddingHorizontal: 8 },
  weekday: { flex: 1, textAlign: "center" },
  gridClip: { height: ROW * ROWS, overflow: "hidden" },
  row: { flexDirection: "row", height: ROW, paddingHorizontal: 8 },
  cell: { flex: 1, alignItems: "center", paddingTop: 4, gap: 3 },
  number: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  dots: { flexDirection: "row", gap: 2, height: 4 },
  dot: { width: 4, height: 4, borderRadius: 2 },
  panel: {
    position: "absolute",
    left: 0,
    right: 0,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    borderCurve: "continuous",
    borderTopWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  handleArea: { paddingTop: 8 },
  grabber: {
    alignSelf: "center",
    width: 36,
    height: 5,
    borderRadius: 3,
    marginBottom: 6,
  },
})
