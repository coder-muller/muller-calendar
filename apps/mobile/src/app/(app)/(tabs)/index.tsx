import { router } from "expo-router"
import { useCallback, useMemo, useState } from "react"
import { StyleSheet, useWindowDimensions, View } from "react-native"
import Animated from "react-native-reanimated"
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context"
import {
  capitalize,
  isSameDay,
  parseDateKey,
  toDateKey,
  visibleRange,
} from "web/calendar/dates"

import { Button } from "@/components/button"
import { IconButton } from "@/components/icon-button"
import { Segmented } from "@/components/segmented"
import { Txt } from "@/components/txt"
import {
  useCalendars,
  useEventPalette,
  usePrefetchAround,
  useVisibleEvents,
} from "@/features/calendar/api"
import { eventsByDay } from "@/features/calendar/by-day"
import { DayHours } from "@/features/calendar/day-hours"
import { EventRow } from "@/features/calendar/event-row"
import { outdatedLabel } from "@/features/calendar/freshness"
import { MonthFold } from "@/features/calendar/month-fold"
import { usePreference } from "@/lib/preferences"
import { useNow } from "@/lib/use-now"
import { useTextScale } from "@/theme/use-text-scale"
import { useTheme } from "@/theme/use-theme"

const monthTitle = new Intl.DateTimeFormat("pt-BR", { month: "long" })
const dayTitle = new Intl.DateTimeFormat("pt-BR", {
  weekday: "long",
  day: "numeric",
  month: "long",
})

/** The tab bar floats over the content; lists end above it. */
const TAB_BAR_ROOM = 96

type Mode = "list" | "hours"
const MODES = [
  { value: "list", label: "Lista" },
  { value: "hours", label: "Horas" },
] as const

export default function CalendarHome() {
  const { colors } = useTheme()
  const { width } = useWindowDimensions()
  const textScale = useTextScale()
  const insets = useSafeAreaInsets()
  const now = useNow()
  const todayKey = toDateKey(now)
  // One object per day, so the grid re-renders at midnight, not every minute.
  const today = useMemo(() => {
    const day = parseDateKey(todayKey)
    if (!day) throw new Error(`Invalid date key: ${todayKey}`)
    return day
  }, [todayKey])
  const [selected, setSelected] = useState(today)
  const [mode, setMode] = usePreference<Mode>("day-mode", "list", (stored) =>
    stored === "list" || stored === "hours" ? stored : undefined
  )

  const range = visibleRange("month", selected)
  const events = useVisibleEvents(range)
  usePrefetchAround(selected)
  const calendars = useCalendars()
  const colorOf = useEventPalette()
  const byDay = useMemo(() => eventsByDay(events.data), [events.data])
  const canCreate = (calendars.data ?? []).some(
    (calendar) => calendar.kind === "standard" && calendar.access === "write"
  )

  const dotsFor = useCallback(
    (day: Date) => {
      const seen = new Set<string>()
      const dots: string[] = []
      for (const event of byDay.get(toDateKey(day)) ?? []) {
        const color = colorOf(event.calendar).solid
        if (seen.has(color)) continue
        seen.add(color)
        dots.push(color)
        if (dots.length === 3) break
      }
      return dots
    },
    [byDay, colorOf]
  )

  const { freshness } = events
  const isMissing = freshness.kind === "missing"
  const dayEvents = byDay.get(toDateKey(selected)) ?? []
  const isToday = isSameDay(selected, today)
  const label = dayTitle.format(selected)

  function newEvent() {
    router.push({
      pathname: "/event/edit",
      params: { day: selected.toISOString() },
    })
  }

  return (
    <SafeAreaView
      style={[styles.flex, { backgroundColor: colors.background }]}
      edges={["top"]}
    >
      <View style={styles.header}>
        <Txt
          variant="largeTitle"
          accessibilityRole="header"
          style={styles.flex}
          numberOfLines={1}
          // The year is what a long month would push out: shrink to keep it.
          adjustsFontSizeToFit
          minimumFontScale={0.5}
        >
          {capitalize(monthTitle.format(selected))}
          <Txt variant="largeTitle" tone="muted">
            {" "}
            {selected.getFullYear()}
          </Txt>
        </Txt>
        {isToday ? null : (
          <Button
            size="sm"
            variant="secondary"
            onPress={() => setSelected(today)}
          >
            Hoje
          </Button>
        )}
        {canCreate ? (
          <IconButton
            symbol="plus"
            label="Novo evento"
            variant="filled"
            onPress={newEvent}
          />
        ) : null}
      </View>

      <MonthFold
        today={today}
        selected={selected}
        onSelect={setSelected}
        dotsFor={dotsFor}
        panelHeader={
          <View style={styles.panelHeader}>
            <View style={styles.flex}>
              <Txt variant="headline" numberOfLines={textScale > 1.2 ? 2 : 1}>
                {isToday
                  ? `Hoje, ${label.split(", ")[1] ?? label}`
                  : capitalize(label)}
              </Txt>
              <Txt variant="footnote" tone="muted">
                {isMissing
                  ? "Não foi possível carregar"
                  : events.isPending && dayEvents.length === 0
                    ? "Carregando…"
                    : dayEvents.length === 0
                      ? "Nada marcado"
                      : `${dayEvents.length} ${dayEvents.length === 1 ? "evento" : "eventos"}`}
              </Txt>
              {freshness.kind === "outdated" ? (
                <Txt variant="footnote" tone="muted">
                  {outdatedLabel(freshness.since, now)}
                </Txt>
              ) : null}
            </View>
            <Segmented options={MODES} value={mode} onChange={setMode} />
          </View>
        }
      >
        {({ scrollHandler }) =>
          mode === "hours" ? (
            <DayHours
              day={selected}
              events={dayEvents}
              colorOf={(event) => colorOf(event.calendar)}
              width={width}
              canCreate={canCreate}
              bottomInset={TAB_BAR_ROOM + insets.bottom}
              onScroll={scrollHandler}
            />
          ) : (
            <Animated.ScrollView
              onScroll={scrollHandler}
              scrollEventThrottle={16}
              alwaysBounceVertical
              contentContainerStyle={{
                paddingBottom: TAB_BAR_ROOM + insets.bottom,
              }}
            >
              {dayEvents.map((event) => (
                <EventRow
                  key={event.id}
                  event={event}
                  day={selected}
                  color={colorOf(event.calendar)}
                />
              ))}
              {dayEvents.length === 0 && !events.isPending ? (
                <View style={styles.empty}>
                  <Txt variant="subhead" tone="muted">
                    {isMissing
                      ? "Os eventos deste período não carregaram. Confira a sua conexão."
                      : isToday
                        ? "Seu dia está livre."
                        : "Nenhum evento neste dia."}
                  </Txt>
                  {isMissing ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onPress={() => void events.refetch()}
                    >
                      Tentar de novo
                    </Button>
                  ) : canCreate ? (
                    <Button size="sm" variant="secondary" onPress={newEvent}>
                      Criar evento
                    </Button>
                  ) : null}
                </View>
              ) : null}
            </Animated.ScrollView>
          )
        }
      </MonthFold>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 10,
  },
  panelHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 20,
    paddingBottom: 10,
  },
  empty: {
    alignItems: "flex-start",
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 16,
  },
})
