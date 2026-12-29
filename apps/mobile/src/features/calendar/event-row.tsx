import { router } from "expo-router"
import { SymbolView } from "expo-symbols"
import { memo } from "react"
import { Pressable, StyleSheet, View } from "react-native"
import { addDays, formatTime, startOfDay } from "web/calendar/dates"

import { Txt } from "@/components/txt"
import { radius } from "@/theme/tokens"
import { useTextScale } from "@/theme/use-text-scale"
import { useTheme } from "@/theme/use-theme"

import type { EventColor, VisibleEvent } from "./api"

/** "Dia todo", or the times this event has on `day` (a multi-day one shows its edge). */
function timesOn(event: VisibleEvent, day: Date) {
  if (event.allDay) return { top: "Dia todo", bottom: null }
  const dayStart = startOfDay(day).getTime()
  const startsToday = event.start.getTime() >= dayStart
  const endsToday = event.end.getTime() <= addDays(startOfDay(day), 1).getTime()
  if (startsToday && endsToday) {
    return { top: formatTime(event.start), bottom: formatTime(event.end) }
  }
  if (startsToday) return { top: formatTime(event.start), bottom: "segue" }
  if (endsToday) return { top: "até", bottom: formatTime(event.end) }
  return { top: "Dia todo", bottom: null }
}

/** One event of the day: times, the calendar's colour rule, title and calendar. */
export const EventRow = memo(function EventRow({
  event,
  day,
  color,
}: {
  event: VisibleEvent
  day: Date
  color: EventColor
}) {
  const { colors } = useTheme()
  const textScale = useTextScale()
  const times = timesOn(event, day)
  const hasCall = event.links.length > 0

  return (
    <Pressable
      onPress={() =>
        router.push({ pathname: "/event/[id]", params: { id: event.id } })
      }
      style={({ pressed }) => [
        styles.row,
        pressed && { backgroundColor: colors.muted },
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${event.title}, ${times.top}${
        times.bottom ? ` a ${times.bottom}` : ""
      }, ${event.calendar.name}`}
    >
      <View style={[styles.times, { width: Math.round(58 * textScale) }]}>
        <Txt variant="number" numberOfLines={1}>
          {times.top}
        </Txt>
        {times.bottom ? (
          <Txt variant="footnote" tone="muted" tabular numberOfLines={1}>
            {times.bottom}
          </Txt>
        ) : null}
      </View>
      <View style={[styles.rule, { backgroundColor: color.solid }]} />
      <View style={styles.body}>
        <Txt variant="bodyMedium" numberOfLines={2}>
          {event.title || "(sem título)"}
        </Txt>
        <View style={styles.meta}>
          <Txt
            variant="footnote"
            tone="muted"
            numberOfLines={1}
            style={styles.flex}
          >
            {event.calendar.name}
          </Txt>
          {event.series ? (
            <SymbolView
              name="repeat"
              size={12}
              tintColor={colors.mutedForeground}
            />
          ) : null}
          {hasCall ? (
            <SymbolView
              name="video"
              size={13}
              tintColor={colors.mutedForeground}
            />
          ) : null}
        </View>
      </View>
    </Pressable>
  )
})

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "stretch",
    marginHorizontal: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 12,
    borderRadius: radius.lg,
    borderCurve: "continuous",
  },
  times: { alignItems: "flex-end", paddingTop: 1 },
  rule: { width: 3, borderRadius: 1.5 },
  body: { flex: 1, gap: 2 },
  meta: { flexDirection: "row", alignItems: "center", gap: 6 },
  flex: { flexShrink: 1 },
})
