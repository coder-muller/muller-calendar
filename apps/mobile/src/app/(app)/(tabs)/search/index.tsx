import { router, Stack } from "expo-router"
import { SymbolView } from "expo-symbols"
import { memo, useState } from "react"
import { FlatList, Pressable, StyleSheet, View } from "react-native"
import { formatTime, startOfDay } from "web/calendar/dates"
import { explainMatch, shortDay, type Range } from "web/calendar/event-search"
import type { CalendarEvent } from "web/calendar/types"

import { Txt } from "@/components/txt"
import { useCalendars, useEventPalette } from "@/features/calendar/api"
import { useEventSearch } from "@/features/calendar/search-api"
import { errorMessage } from "@/lib/api"
import { useNow } from "@/lib/use-now"
import { fonts, radius } from "@/theme/tokens"
import { useTheme } from "@/theme/use-theme"

/** Text with the matched spans in bold (no colour: the decision for search). */
function Marked({
  text,
  ranges,
  variant,
  tone,
  lines,
}: {
  text: string
  ranges: readonly Range[]
  variant: "bodyMedium" | "footnote"
  tone?: "muted"
  lines: number
}) {
  const parts: { text: string; bold: boolean }[] = []
  let at = 0
  for (const [start, end] of ranges) {
    if (start > at) parts.push({ text: text.slice(at, start), bold: false })
    parts.push({ text: text.slice(start, end), bold: true })
    at = end
  }
  if (at < text.length) parts.push({ text: text.slice(at), bold: false })
  return (
    <Txt variant={variant} tone={tone} numberOfLines={lines}>
      {parts.map((part, index) =>
        part.bold ? (
          // Spans are positional slices of one text.
          // oxlint-disable-next-line react/no-array-index-key
          <Txt key={index} variant={variant} style={styles.bold}>
            {part.text}
          </Txt>
        ) : (
          part.text
        )
      )}
    </Txt>
  )
}

const Result = memo(function Result({
  event,
  calendarName,
  color,
  terms,
  today,
}: {
  event: CalendarEvent
  calendarName: string
  color: string
  terms: readonly string[]
  today: Date
}) {
  const { colors } = useTheme()
  const why = explainMatch(event, calendarName, terms)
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
    >
      <View style={[styles.rule, { backgroundColor: color }]} />
      <View style={styles.body}>
        <Marked
          text={event.title || "(sem título)"}
          ranges={why.titleRanges}
          variant="bodyMedium"
          lines={2}
        />
        <Txt variant="footnote" tone="muted" numberOfLines={1}>
          {shortDay(event.start, today)}
          {event.allDay ? " · Dia todo" : ` · ${formatTime(event.start)}`}
          {" · "}
          {calendarName}
        </Txt>
        {why.snippet && why.field !== "calendar" ? (
          <Marked
            text={why.snippet.text}
            ranges={why.snippet.ranges}
            variant="footnote"
            tone="muted"
            lines={2}
          />
        ) : null}
      </View>
    </Pressable>
  )
})

/**
 * The search tab: the system search field (in the tab bar on iOS 26, under
 * the large title on 18), results as the person types, one row per event,
 * matches in bold. A row opens the event's sheet.
 */
export default function Search() {
  const { colors } = useTheme()
  const [text, setText] = useState("")
  const search = useEventSearch(text)
  const calendars = useCalendars()
  const colorOf = useEventPalette()
  const now = useNow()
  const today = startOfDay(now)
  const byId = new Map((calendars.data ?? []).map((c) => [c.id, c]))
  const results = text.trim() ? (search.data ?? []) : []

  return (
    <>
      <Stack.Screen options={{ title: "Buscar", headerLargeTitle: true }} />
      <Stack.SearchBar
        placeholder="Eventos, pessoas, links…"
        onChangeText={(event) => setText(event.nativeEvent.text)}
        onCancelButtonPress={() => setText("")}
        autoCapitalize="none"
        cancelButtonText="Cancelar"
        // On iOS 18 the field sits under the large title: keep it in view.
        hideWhenScrolling={false}
        tintColor={colors.foreground}
      />
      <FlatList
        data={results}
        keyExtractor={(event) => event.id}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => {
          const calendar = byId.get(item.calendarId)
          return (
            <Result
              event={item}
              calendarName={calendar?.name ?? ""}
              color={calendar ? colorOf(calendar).solid : colors.ring}
              terms={search.terms}
              today={today}
            />
          )
        }}
        ListEmptyComponent={
          <View style={styles.empty}>
            {text.trim() === "" ? (
              <>
                <SymbolView
                  name="magnifyingglass"
                  size={28}
                  tintColor={colors.ring}
                />
                <Txt variant="subhead" tone="muted" style={styles.center}>
                  Busque por título, descrição, link ou calendário.
                </Txt>
              </>
            ) : search.isError ? (
              <Txt variant="subhead" tone="destructive" style={styles.center}>
                {errorMessage(
                  search.error,
                  "Não foi possível buscar agora. Tente de novo."
                )}
              </Txt>
            ) : search.isFetching || !search.settled ? null : (
              <Txt variant="subhead" tone="muted" style={styles.center}>
                Nada encontrado para “{text.trim()}”.
              </Txt>
            )}
          </View>
        }
      />
    </>
  )
}

const styles = StyleSheet.create({
  list: { paddingBottom: 120, paddingTop: 8 },
  row: {
    flexDirection: "row",
    gap: 12,
    marginHorizontal: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.lg,
    borderCurve: "continuous",
  },
  rule: { width: 3, borderRadius: 1.5 },
  body: { flex: 1, gap: 2 },
  bold: { fontFamily: fonts.sansSemibold },
  empty: {
    alignItems: "center",
    gap: 10,
    paddingTop: 80,
    paddingHorizontal: 32,
  },
  center: { textAlign: "center" },
})
