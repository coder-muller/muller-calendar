import * as Haptics from "expo-haptics"
import { router } from "expo-router"
import { memo, useMemo } from "react"
import { Pressable, StyleSheet, View } from "react-native"
import Animated, {
  type useAnimatedScrollHandler,
} from "react-native-reanimated"
import {
  formatHourLabel,
  formatTime,
  isSameDay,
  minutesOfDay,
  snapMinutes,
} from "web/calendar/dates"
import { isLaneItem, layoutDay } from "web/calendar/layout"

import { Txt } from "@/components/txt"
import { useNow } from "@/lib/use-now"
import { fonts, radius } from "@/theme/tokens"
import { useTheme } from "@/theme/use-theme"

import type { EventColor, VisibleEvent } from "./api"

const HOUR_HEIGHT = 56
const GUTTER = 52
const MIN_BLOCK_MINUTES = 30

/**
 * One day as a time grid. Overlaps are laid out like the web (and Google):
 * columns that widen where nothing collides. All-day and 24 h+ events sit in
 * a strip above. Holding an empty slot creates an event there.
 */
export const DayHours = memo(function DayHours({
  day,
  events,
  colorOf,
  width,
  canCreate,
  bottomInset,
  onScroll,
}: {
  day: Date
  events: VisibleEvent[]
  colorOf: (event: VisibleEvent) => EventColor
  width: number
  canCreate: boolean
  bottomInset: number
  /** The month fold's handler: scrolling the hours folds the month too. */
  onScroll?: ReturnType<typeof useAnimatedScrollHandler>
}) {
  const { colors } = useTheme()
  const clock = useNow()
  const isToday = isSameDay(day, clock)
  const now = minutesOfDay(clock)
  const lanes = events.filter(isLaneItem)
  const timed = useMemo(() => events.filter((e) => !isLaneItem(e)), [events])
  const { placements } = useMemo(
    () => layoutDay(timed, day, { minMinutes: MIN_BLOCK_MINUTES }),
    [timed, day]
  )
  const columnWidth = width - GUTTER - 12
  // Opens an hour before now (today) or at the first event, else at 07:00.
  const firstMinutes = isToday ? now - 60 : (placements[0]?.top ?? 7 * 60) - 30
  const initialY = Math.max(0, (firstMinutes / 60) * HOUR_HEIGHT)

  function createAt(y: number) {
    if (!canCreate) return
    const minutes = Math.min(
      23 * 60 + 30,
      Math.max(0, snapMinutes((y / HOUR_HEIGHT) * 60, 30))
    )
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
    router.push({
      pathname: "/event/edit",
      params: { day: day.toISOString(), minutes: String(minutes) },
    })
  }

  return (
    <View style={styles.flex}>
      {lanes.length > 0 ? (
        <View style={[styles.lanes, { borderBottomColor: colors.border }]}>
          {lanes.map((event) => {
            const color = colorOf(event)
            return (
              <Pressable
                key={event.id}
                onPress={() =>
                  router.push({
                    pathname: "/event/[id]",
                    params: { id: event.id },
                  })
                }
                style={[styles.chip, { backgroundColor: color.soft }]}
                accessibilityRole="button"
              >
                <View
                  style={[styles.chipDot, { backgroundColor: color.solid }]}
                />
                <Txt
                  variant="footnote"
                  numberOfLines={1}
                  style={styles.chipText}
                >
                  {event.title}
                </Txt>
              </Pressable>
            )
          })}
        </View>
      ) : null}
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentOffset={{ x: 0, y: initialY }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: bottomInset }}
      >
        <Pressable
          style={{ height: HOUR_HEIGHT * 24 + 16 }}
          onLongPress={(e) => createAt(e.nativeEvent.locationY)}
          delayLongPress={450}
          accessibilityHint={
            canCreate
              ? "Toque e segure num horário para criar um evento"
              : undefined
          }
        >
          {Array.from({ length: 24 }, (_, hour) => (
            <View
              key={hour}
              style={[styles.hourRow, { top: hour * HOUR_HEIGHT }]}
            >
              {hour > 0 ? (
                <Txt
                  variant="caption"
                  tone="muted"
                  tabular
                  style={styles.hourLabel}
                >
                  {formatHourLabel(hour)}
                </Txt>
              ) : null}
              <View
                style={[styles.hourLine, { backgroundColor: colors.border }]}
              />
            </View>
          ))}
          {placements.map((p) => {
            const color = colorOf(p.item)
            const left = GUTTER + (columnWidth * p.column) / p.columns
            const blockWidth = (columnWidth * p.span) / p.columns - 2
            const height = (p.height / 60) * HOUR_HEIGHT - 2
            const roomy = height > 40
            return (
              <Pressable
                key={p.item.id}
                onPress={() =>
                  router.push({
                    pathname: "/event/[id]",
                    params: { id: p.item.id },
                  })
                }
                style={({ pressed }) => [
                  styles.block,
                  {
                    top: (p.top / 60) * HOUR_HEIGHT + 1,
                    left,
                    width: blockWidth,
                    height,
                    backgroundColor: color.soft,
                    borderLeftColor: color.solid,
                    opacity: pressed ? 0.7 : 1,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel={`${p.item.title}, ${formatTime(p.item.start)} a ${formatTime(p.item.end)}`}
              >
                <Txt
                  variant="footnote"
                  numberOfLines={roomy ? 2 : 1}
                  style={{ fontFamily: fonts.sansSemibold }}
                >
                  {p.item.title || "(sem título)"}
                </Txt>
                {roomy ? (
                  <Txt variant="caption" tone="muted" tabular numberOfLines={1}>
                    {formatTime(p.item.start)} – {formatTime(p.item.end)}
                  </Txt>
                ) : null}
              </Pressable>
            )
          })}
          {isToday ? (
            <View
              style={[styles.now, { top: (now / 60) * HOUR_HEIGHT }]}
              pointerEvents="none"
            >
              <View style={[styles.nowChip, { backgroundColor: colors.now }]}>
                <Txt variant="caption" tabular style={styles.nowText}>
                  {formatTime(clock)}
                </Txt>
              </View>
              <View style={[styles.nowLine, { backgroundColor: colors.now }]} />
            </View>
          ) : null}
        </Pressable>
      </Animated.ScrollView>
    </View>
  )
})

const styles = StyleSheet.create({
  flex: { flex: 1 },
  lanes: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    paddingLeft: GUTTER,
    paddingRight: 12,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    maxWidth: "100%",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.sm,
    borderCurve: "continuous",
  },
  chipDot: { width: 6, height: 6, borderRadius: 3 },
  chipText: { fontFamily: fonts.sansMedium, flexShrink: 1 },
  hourRow: { position: "absolute", left: 0, right: 0, height: HOUR_HEIGHT },
  hourLabel: {
    position: "absolute",
    top: -8,
    left: 0,
    width: GUTTER - 8,
    textAlign: "right",
  },
  hourLine: {
    position: "absolute",
    top: 0,
    left: GUTTER,
    right: 0,
    height: StyleSheet.hairlineWidth,
  },
  block: {
    position: "absolute",
    borderRadius: radius.sm,
    borderCurve: "continuous",
    borderLeftWidth: 3,
    paddingHorizontal: 6,
    paddingVertical: 3,
    overflow: "hidden",
  },
  now: {
    position: "absolute",
    left: 0,
    right: 0,
    height: 18,
    marginTop: -9,
    flexDirection: "row",
    alignItems: "center",
  },
  nowChip: {
    width: GUTTER - 4,
    marginLeft: 2,
    borderRadius: 4,
    alignItems: "center",
    paddingVertical: 1,
  },
  nowText: { color: "#ffffff" },
  nowLine: { flex: 1, height: 1.5 },
})
