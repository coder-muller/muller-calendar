import { useQueryClient } from "@tanstack/react-query"
import * as Haptics from "expo-haptics"
import { useEffect } from "react"
import { router, useLocalSearchParams } from "expo-router"
import { SymbolView, type SFSymbol } from "expo-symbols"
import {
  ActionSheetIOS,
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native"
import {
  addDays,
  capitalize,
  formatDuration,
  formatTime,
  isSameDay,
} from "web/calendar/dates"
import { describeLink, isHttpUrl, primaryMeetingLink } from "web/calendar/links"
import { describeRule } from "web/calendar/recurrence-copy"

import { Button } from "@/components/button"
import { useToast } from "@/components/toast"
import { Txt } from "@/components/txt"
import { useCalendars, useEventPalette } from "@/features/calendar/api"
import {
  useDeleteEvent,
  useEvent,
  useRestoreEvent,
} from "@/features/calendar/event-api"
import { EventHistory } from "@/features/calendar/event-history"
import { askSeriesScope } from "@/features/calendar/series-scope"
import { errorMessage } from "@/lib/api"
import { useNow } from "@/lib/use-now"
import { radius } from "@/theme/tokens"
import { useTheme } from "@/theme/use-theme"

const longDay = new Intl.DateTimeFormat("pt-BR", {
  weekday: "long",
  day: "numeric",
  month: "long",
})
const longDayYear = new Intl.DateTimeFormat("pt-BR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
})

function dayText(date: Date, now: Date) {
  const format =
    date.getFullYear() === now.getFullYear() ? longDay : longDayYear
  return capitalize(format.format(date))
}

/** The when of an event in two lines: the day(s), then the hours. */
function whenLines(start: Date, end: Date, allDay: boolean, now: Date) {
  if (allDay) {
    const last = addDays(end, -1)
    return isSameDay(start, last)
      ? { day: dayText(start, now), time: "Dia todo" }
      : { day: `${dayText(start, now)} até`, time: dayText(last, now) }
  }
  const minutes = (end.getTime() - start.getTime()) / 60_000
  if (isSameDay(start, end) || minutes < 24 * 60) {
    return {
      day: dayText(start, now),
      time: `${formatTime(start)} – ${formatTime(end)} · ${formatDuration(minutes)}`,
    }
  }
  return {
    day: `${dayText(start, now)}, ${formatTime(start)}`,
    time: `até ${dayText(end, now)}, ${formatTime(end)}`,
  }
}

function openLink(url: string) {
  // Only http(s) is ever opened, whatever was stored.
  if (isHttpUrl(url)) void Linking.openURL(url.trim())
}

export default function EventDetail() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { colors } = useTheme()
  const event = useEvent(id)
  const calendars = useCalendars()
  const colorOf = useEventPalette()
  const remove = useDeleteEvent()
  const restore = useRestoreEvent()
  const toast = useToast()
  const now = useNow()
  const queryClient = useQueryClient()

  // Opened from a stale window (deleted elsewhere): the lists drop it too.
  const gone = !event.isPending && !event.isFetching && event.data === null
  useEffect(() => {
    if (gone) void queryClient.invalidateQueries({ queryKey: ["space"] })
  }, [gone, queryClient])

  if (event.isPending) {
    return (
      <View style={[styles.center, { backgroundColor: colors.card }]}>
        <ActivityIndicator />
      </View>
    )
  }

  const data = event.data
  const calendar = calendars.data?.find((c) => c.id === data?.calendarId)
  if (!data || !calendar) {
    return (
      <View style={[styles.center, { backgroundColor: colors.card }]}>
        <Txt variant="headline">Evento indisponível</Txt>
        <Txt variant="subhead" tone="muted" style={styles.centerText}>
          Ele foi excluído ou você não tem mais acesso a ele.
        </Txt>
        <Button size="sm" variant="secondary" onPress={() => router.back()}>
          Fechar
        </Button>
      </View>
    )
  }

  const color = colorOf(calendar)
  const when = whenLines(data.start, data.end, data.allDay, now)
  const meeting = primaryMeetingLink(data.links)
  const otherLinks = data.links.filter((link) => link !== meeting)
  const readOnly = calendar.kind === "holidays"

  async function confirmDelete() {
    if (!data) return
    let scope: "this" | "following" | "all" | undefined
    if (data.series) {
      const chosen = await askSeriesScope({
        title: "Excluir evento repetido",
        destructive: true,
      })
      if (!chosen) return
      scope = chosen
    } else {
      const ok = await new Promise<boolean>((resolve) =>
        ActionSheetIOS.showActionSheetWithOptions(
          {
            title: data.title,
            options: ["Excluir evento", "Cancelar"],
            destructiveButtonIndex: 0,
            cancelButtonIndex: 1,
          },
          (index) => resolve(index === 0)
        )
      )
      if (!ok) return
    }
    remove.mutate(
      { event: data, scope },
      {
        onSuccess: (deleted) => {
          void Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Success
          )
          router.back()
          // A single event can be put back (the server keeps it for 24 h).
          toast({
            message: "Evento excluído",
            action: deleted.series
              ? undefined
              : {
                  label: "Desfazer",
                  onPress: () => restore.mutate(deleted.eventId),
                },
          })
        },
        onError: () =>
          void Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Error
          ),
      }
    )
  }

  return (
    <ScrollView
      style={{ backgroundColor: colors.card }}
      contentContainerStyle={styles.content}
    >
      <View style={styles.calendarRow}>
        <View style={[styles.dot, { backgroundColor: color.solid }]} />
        <Txt variant="footnote" tone="muted" numberOfLines={1}>
          {calendar.name}
          {calendar.visibility === "private" ? " · Só eu" : ""}
        </Txt>
      </View>
      <Txt variant="title" selectable accessibilityRole="header">
        {data.title || "(sem título)"}
      </Txt>

      <View style={styles.group}>
        <Line symbol="calendar" text={when.day} sub={when.time} />
        {data.series ? (
          <Line
            symbol="repeat"
            text={describeRule(data.series.rule, data.start)}
          />
        ) : null}
      </View>

      {meeting ? (
        <Button onPress={() => openLink(meeting)}>
          <SymbolView
            name="video.fill"
            size={17}
            tintColor={colors.primaryForeground}
          />
          <Txt variant="bodyMedium" tone="inverse">
            Entrar · {describeLink(meeting).label}
          </Txt>
        </Button>
      ) : null}

      {otherLinks.length > 0 ? (
        <View style={[styles.card, { borderColor: colors.border }]}>
          {otherLinks.map((link, index) => {
            const described = describeLink(link)
            return (
              <Pressable
                key={link}
                onPress={() => openLink(link)}
                accessibilityRole="link"
                accessibilityLabel={`${described.label}, abre no navegador`}
                style={({ pressed }) => [
                  styles.linkRow,
                  index > 0 && {
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderTopColor: colors.border,
                  },
                  pressed && { backgroundColor: colors.muted },
                ]}
              >
                <SymbolView
                  name="link"
                  size={15}
                  tintColor={colors.mutedForeground}
                />
                <Txt variant="subhead" numberOfLines={1} style={styles.flex}>
                  {described.label}
                </Txt>
                <SymbolView
                  name="arrow.up.right"
                  size={13}
                  tintColor={colors.ring}
                />
              </Pressable>
            )
          })}
        </View>
      ) : null}

      {data.description ? (
        <Txt variant="callout" selectable style={styles.description}>
          {data.description}
        </Txt>
      ) : null}

      {remove.error ? (
        <Txt variant="footnote" tone="destructive" accessibilityRole="alert">
          {errorMessage(
            remove.error,
            "Não foi possível excluir o evento. Tente novamente."
          )}
        </Txt>
      ) : null}

      {readOnly ? null : (
        <View style={styles.actions}>
          {data.canEdit ? (
            <Button
              variant="secondary"
              style={styles.flex}
              onPress={() =>
                router.push({
                  pathname: "/event/edit",
                  params: { id: data.id },
                })
              }
            >
              Editar
            </Button>
          ) : null}
          {calendar.access === "write" ? (
            <Button
              variant="secondary"
              style={styles.flex}
              onPress={() =>
                router.push({
                  pathname: "/event/edit",
                  params: { id: data.id, duplicate: "1" },
                })
              }
            >
              Duplicar
            </Button>
          ) : null}
          {data.canDelete ? (
            <Button
              variant="secondary"
              style={styles.flex}
              pending={remove.isPending}
              onPress={() => void confirmDelete()}
              accessibilityLabel="Excluir evento"
            >
              <Txt variant="bodyMedium" tone="destructive">
                Excluir
              </Txt>
            </Button>
          ) : null}
        </View>
      )}

      <EventHistory eventId={data.eventId} />

      {data.createdBy ? (
        <Txt variant="footnote" tone="muted">
          Criado por {data.createdBy.name}
        </Txt>
      ) : null}
    </ScrollView>
  )
}

function Line({
  symbol,
  text,
  sub,
}: {
  symbol: SFSymbol
  text: string
  sub?: string
}) {
  const { colors } = useTheme()
  return (
    <View style={styles.line}>
      <SymbolView
        name={symbol}
        size={16}
        tintColor={colors.mutedForeground}
        style={styles.lineIcon}
      />
      <View style={styles.flex}>
        <Txt variant="callout">{text}</Txt>
        {sub ? (
          <Txt variant="subhead" tone="muted" tabular>
            {sub}
          </Txt>
        ) : null}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  content: { padding: 24, paddingTop: 28, gap: 18 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    padding: 24,
  },
  centerText: { textAlign: "center" },
  flex: { flex: 1 },
  calendarRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  group: { gap: 12 },
  line: { flexDirection: "row", gap: 12 },
  lineIcon: { marginTop: 2 },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.xl,
    borderCurve: "continuous",
    overflow: "hidden",
  },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 14,
  },
  description: { lineHeight: 24 },
  actions: { flexDirection: "row", gap: 8, marginTop: 4 },
})
