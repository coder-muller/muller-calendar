import { router, Stack } from "expo-router"
import { useState } from "react"
import { RefreshControl, ScrollView } from "react-native"
import type { Calendar } from "web/calendar/types"

import { ListRow, ListSection } from "@/components/grouped-list"
import { NativeSwitch } from "@/components/native-switch"
import { useCalendars } from "@/features/calendar/api"
import { useSetCalendarHidden } from "@/features/space-settings/api"
import {
  CalendarDot,
  InlineError,
  LoadState,
  screenStyles,
} from "@/features/space-settings/parts"
import { errorMessage } from "@/lib/api"
import { useTheme } from "@/theme/use-theme"

/**
 * The calendars I can see, in the sidebar's three groups. The switch is
 * mine alone (what I see); a row opens the calendar's editor when I may
 * change or delete it. "+" creates one.
 */
export default function Calendars() {
  const { colors } = useTheme()
  const calendars = useCalendars()
  const setHidden = useSetCalendarHidden()
  const [refreshing, setRefreshing] = useState(false)

  const list = calendars.data ?? []
  const shared = list.filter(
    (item) => item.visibility === "space" && item.kind === "standard"
  )
  const holidays = list.filter((item) => item.kind === "holidays")
  const mine = list.filter(
    (item) => item.visibility !== "space" && item.kind !== "holidays"
  )

  function row(calendar: Calendar) {
    const editable = calendar.canEdit || calendar.canDelete
    return (
      <ListRow
        key={calendar.id}
        leading={<CalendarDot color={calendar.color} />}
        title={calendar.name}
        subtitle={
          calendar.kind === "standard" && calendar.access === "read"
            ? "Só visualização"
            : undefined
        }
        chevron={editable}
        accessibilityHint={editable ? "Editar o calendário" : undefined}
        onPress={
          editable
            ? () =>
                router.push({
                  pathname: "/space/calendar-form",
                  params: { id: calendar.id },
                })
            : undefined
        }
        trailing={
          <NativeSwitch
            value={!calendar.hidden}
            label={`Mostrar ${calendar.name}`}
            onValueChange={(show) =>
              setHidden.mutate({ id: calendar.id, hidden: !show })
            }
          />
        }
      />
    )
  }

  async function refresh() {
    setRefreshing(true)
    try {
      await calendars.refetch()
    } finally {
      setRefreshing(false)
    }
  }

  return (
    <>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon="plus"
          accessibilityLabel="Novo calendário"
          tintColor={colors.foreground}
          onPress={() => router.push("/space/calendar-form")}
        />
      </Stack.Toolbar>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={screenStyles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
          />
        }
      >
        {!calendars.data ? (
          <LoadState
            error={calendars.isError}
            message="Não foi possível carregar os calendários"
            onRetry={() => void refresh()}
          />
        ) : (
          <>
            {setHidden.error ? (
              <InlineError
                message={errorMessage(
                  setHidden.error,
                  "Não foi possível mostrar ou ocultar o calendário. Tente novamente."
                )}
              />
            ) : null}
            <ListSection
              title="Do espaço"
              footer="Mostrar ou ocultar muda só o que você vê."
            >
              {shared.map(row)}
            </ListSection>
            {mine.length > 0 ? (
              <ListSection
                title="Só seus"
                footer="Só você vê estes calendários e os eventos deles."
              >
                {mine.map(row)}
              </ListSection>
            ) : null}
            {holidays.length > 0 ? (
              <ListSection
                title="Feriados"
                footer="Quem pode editar o espaço liga ou desliga os feriados em Ajustes do espaço."
              >
                {holidays.map(row)}
              </ListSection>
            ) : null}
          </>
        )}
      </ScrollView>
    </>
  )
}
