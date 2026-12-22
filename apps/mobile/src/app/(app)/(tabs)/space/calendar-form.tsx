import {
  CALENDAR_NAME_MAX,
  DEFAULT_CALENDAR_COLOR,
  type CalendarColor,
  type CalendarVisibility,
} from "api/calendar-shared"
import { router, useLocalSearchParams } from "expo-router"
import { useState } from "react"
import { Alert, StyleSheet, View } from "react-native"
import type { Calendar } from "web/calendar/types"

import { Button } from "@/components/button"
import { ListRow, ListSection } from "@/components/grouped-list"
import { TextField } from "@/components/text-field"
import { Txt } from "@/components/txt"
import { useCalendars } from "@/features/calendar/api"
import { can } from "@/features/space-settings/access"
import {
  useCreateCalendar,
  useDeleteCalendar,
  useUpdateCalendar,
} from "@/features/space-settings/api"
import { ColorSwatches } from "@/features/space-settings/color-swatches"
import { SheetFrame } from "@/features/space-settings/sheet"
import { useCurrentSpace } from "@/features/spaces/api"
import { errorMessage } from "@/lib/api"

/**
 * Creates a calendar (name, colour, who sees it) or edits one (name, colour,
 * delete). Who sees a calendar never changes after it is created.
 */
export default function CalendarForm() {
  const { id } = useLocalSearchParams<{ id?: string }>()
  const calendars = useCalendars()
  const calendar = id
    ? calendars.data?.find((item) => item.id === id)
    : undefined

  if (id && !calendar) {
    return (
      <SheetFrame title="Calendário">
        <Txt tone="muted">
          {calendars.isPending
            ? "Carregando…"
            : "Este calendário não existe mais."}
        </Txt>
      </SheetFrame>
    )
  }

  return <Form calendar={calendar} />
}

function Form({ calendar }: { calendar: Calendar | undefined }) {
  const current = useCurrentSpace()
  const create = useCreateCalendar()
  const update = useUpdateCalendar()
  const remove = useDeleteCalendar()
  const mayShare = can(current.data?.me, "calendar", "create")
  const [name, setName] = useState(calendar?.name ?? "")
  const [color, setColor] = useState<CalendarColor>(
    calendar?.color ?? DEFAULT_CALENDAR_COLOR
  )
  const [visibility, setVisibility] = useState<CalendarVisibility>(
    mayShare ? "space" : "private"
  )
  const [nameError, setNameError] = useState<string>()

  const editing = calendar !== undefined
  const canEdit = !editing || calendar.canEdit
  const busy = create.isPending || update.isPending || remove.isPending
  const failure = create.error ?? update.error
  // With the permission, a shared calendar that cannot go is the last one.
  const isLastShared =
    editing &&
    !calendar.canDelete &&
    calendar.visibility === "space" &&
    calendar.kind === "standard" &&
    can(current.data?.me, "calendar", "delete")

  function save() {
    const trimmed = name.trim().replace(/\s+/g, " ")
    if (trimmed.length === 0) {
      setNameError("Dê um nome ao calendário")
      return
    }
    if (trimmed.length > CALENDAR_NAME_MAX) {
      setNameError(`Use no máximo ${CALENDAR_NAME_MAX} caracteres`)
      return
    }
    if (!editing) {
      create.mutate(
        { name: trimmed, color, visibility },
        { onSuccess: () => router.back() }
      )
      return
    }
    const changes = {
      ...(trimmed === calendar.name ? {} : { name: trimmed }),
      ...(color === calendar.color ? {} : { color }),
    }
    if (Object.keys(changes).length === 0) {
      router.back()
      return
    }
    update.mutate(
      { id: calendar.id, ...changes },
      { onSuccess: () => router.back() }
    )
  }

  function confirmDelete() {
    if (!calendar) return
    Alert.alert(
      `Excluir ${calendar.name}?`,
      calendar.visibility === "space"
        ? "O calendário e todos os eventos dele serão excluídos para todo o espaço. Não dá para desfazer."
        : "O calendário e todos os eventos dele serão excluídos. Não dá para desfazer.",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Excluir",
          style: "destructive",
          onPress: () =>
            remove.mutate(
              { id: calendar.id },
              {
                onSuccess: () => router.back(),
                onError: (error) =>
                  Alert.alert(
                    "Não foi possível excluir",
                    errorMessage(
                      error,
                      "Não foi possível excluir o calendário. Tente novamente."
                    )
                  ),
              }
            ),
        },
      ]
    )
  }

  return (
    <SheetFrame
      title={editing ? "Editar calendário" : "Novo calendário"}
      scroll
      busy={busy}
    >
      <TextField
        label="Nome do calendário"
        value={name}
        onChangeText={(value) => {
          setName(value)
          setNameError(undefined)
        }}
        editable={canEdit && !busy}
        autoFocus={!editing}
        autoCapitalize="sentences"
        returnKeyType="done"
        onSubmitEditing={save}
        maxLength={CALENDAR_NAME_MAX + 10}
        error={nameError}
      />

      <View style={styles.field}>
        <Txt variant="footnote" tone="muted">
          Cor
        </Txt>
        <ColorSwatches
          value={color}
          onChange={setColor}
          disabled={!canEdit || busy}
        />
      </View>

      {editing ? (
        <Txt variant="footnote" tone="muted">
          {calendar.visibility === "space"
            ? "Todo mundo no espaço vê este calendário."
            : "Só você vê este calendário e os eventos dele."}
        </Txt>
      ) : (
        <ListSection title="Quem vê">
          <ListRow
            title="Espaço"
            subtitle={
              mayShare
                ? "Todo mundo no espaço vê este calendário."
                : "Você não tem permissão para criar calendários do espaço."
            }
            checked={visibility === "space"}
            disabled={!mayShare || busy}
            onPress={() => setVisibility("space")}
          />
          <ListRow
            title="Só eu"
            subtitle="Só você vê este calendário e os eventos dele."
            checked={visibility === "private"}
            disabled={busy}
            onPress={() => setVisibility("private")}
          />
        </ListSection>
      )}

      {failure ? (
        <Txt variant="footnote" tone="destructive" accessibilityRole="alert">
          {errorMessage(
            failure,
            editing
              ? "Não foi possível salvar o calendário. Tente novamente."
              : "Não foi possível criar o calendário. Tente novamente."
          )}
        </Txt>
      ) : null}

      {canEdit ? (
        <Button pending={create.isPending || update.isPending} onPress={save}>
          {editing ? "Salvar" : "Criar calendário"}
        </Button>
      ) : null}

      {editing && (calendar.canDelete || isLastShared) ? (
        <View style={styles.field}>
          <Button
            variant="ghost"
            pending={remove.isPending}
            disabled={!calendar.canDelete || busy}
            onPress={confirmDelete}
          >
            <Txt tone="destructive" variant="bodyMedium">
              Excluir calendário
            </Txt>
          </Button>
          {isLastShared ? (
            <Txt variant="footnote" tone="muted" style={styles.center}>
              O espaço precisa ter pelo menos um calendário compartilhado.
            </Txt>
          ) : null}
        </View>
      ) : null}
    </SheetFrame>
  )
}

const styles = StyleSheet.create({
  field: { gap: 8 },
  center: { textAlign: "center" },
})
