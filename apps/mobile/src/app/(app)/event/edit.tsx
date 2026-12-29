import * as Haptics from "expo-haptics"
import { router, Stack, useLocalSearchParams } from "expo-router"
import { useMemo, useRef, useState } from "react"
import {
  ActionSheetIOS,
  ActivityIndicator,
  Alert,
  Keyboard,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type TextInputInstance,
} from "react-native"
import { KeyboardAwareScrollView } from "react-native-keyboard-controller"
import { addDays, startOfDay } from "web/calendar/dates"
import { matchPreset, recurrencePresets } from "web/calendar/recurrence-copy"
import {
  toEventInput,
  type CalendarEvent,
  type EventInput,
} from "web/calendar/types"

import { ListRow, ListSection } from "@/components/grouped-list"
import { MenuPicker } from "@/components/menu-picker"
import { NativeDate } from "@/components/native-date"
import { NativeSwitch } from "@/components/native-switch"
import { useToast } from "@/components/toast"
import { Txt } from "@/components/txt"
import { useCalendars, useEventPalette } from "@/features/calendar/api"
import {
  useCreateEvent,
  useEvent,
  useUpdateEvent,
} from "@/features/calendar/event-api"
import {
  cleanLinks,
  MAX_LINKS,
  moveEnd,
  moveStart,
  needsWideScope,
  newEventTimes,
  toggleAllDay,
  validateEvent,
  type FormErrors,
} from "@/features/calendar/event-form-state"
import { askSeriesScope } from "@/features/calendar/series-scope"
import {
  applyTemplate,
  renderTemplate,
  useTemplates,
  type AppliedTemplate,
} from "@/features/calendar/templates"
import { errorMessage } from "@/lib/api"
import { usePreference } from "@/lib/preferences"
import { fonts, radius } from "@/theme/tokens"
import { useTheme } from "@/theme/use-theme"

type Params = {
  id?: string
  duplicate?: string
  day?: string
  minutes?: string
}

/**
 * New, edit and duplicate in one modal. While the source event loads (edit
 * or duplicate) the form waits, so it never starts from blank values.
 */
export default function EventEditRoute() {
  const params = useLocalSearchParams<Params>()
  const source = useEvent(params.id ?? "")
  const { colors } = useTheme()

  if (params.id && source.isPending) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator />
      </View>
    )
  }
  return (
    <EventForm
      source={params.id ? (source.data ?? null) : null}
      duplicate={params.duplicate === "1"}
      day={params.day ? new Date(params.day) : undefined}
      minutes={params.minutes ? Number(params.minutes) : undefined}
    />
  )
}

function EventForm({
  source,
  duplicate,
  day,
  minutes,
}: {
  source: CalendarEvent | null
  duplicate: boolean
  day: Date | undefined
  minutes: number | undefined
}) {
  const { colors } = useTheme()
  const calendars = useCalendars()
  const colorOf = useEventPalette()
  const toast = useToast()
  const create = useCreateEvent()
  const update = useUpdateEvent()
  const titleInput = useRef<TextInputInstance>(null)
  const [lastCalendar, setLastCalendar] = usePreference<string>(
    "last-calendar",
    "",
    (stored) => stored
  )
  const templates = useTemplates()
  const [applied, setApplied] = useState<AppliedTemplate | null>(null)
  const [fields, setFields] = useState<Record<string, string>>({})

  const writable = (calendars.data ?? []).filter(
    (c) => c.kind === "standard" && c.access === "write"
  )
  const editing = source !== null && !duplicate

  const [initial] = useState<EventInput>(() => {
    if (source) return toEventInput(source)
    const fallback = writable.find((c) => c.id === lastCalendar) ?? writable[0]
    const times = newEventTimes(day ?? new Date(), new Date(), minutes)
    return {
      calendarId: fallback?.id ?? "",
      title: "",
      description: "",
      allDay: false,
      links: [],
      start: times.start,
      end: times.end,
      recurrence: null,
    }
  })
  const [values, setValues] = useState<EventInput>(initial)
  const [errors, setErrors] = useState<FormErrors>({})
  const dirty =
    applied !== null || JSON.stringify(values) !== JSON.stringify(initial)
  // With a template in use, its fields write the title and the description.
  const rendered = applied ? renderTemplate(applied, fields) : null
  const offerTemplates =
    !editing && !duplicate && (templates.data?.length ?? 0) > 0
  const pending = create.isPending || update.isPending

  const calendar = (calendars.data ?? []).find(
    (c) => c.id === values.calendarId
  )
  const presets = useMemo(
    () => recurrencePresets(values.start, values.allDay),
    [values.start, values.allDay]
  )
  const preset = matchPreset(values.recurrence, values.start)
  // A rule set on the web that no preset matches stays as it is, listed first.
  const repeatOptions = [
    ...(preset
      ? []
      : [{ value: "custom", label: "Personalizado (definido no site)" }]),
    ...presets.map((p) => ({
      value: p.key as string,
      // The menu's button shows the choice beside "Repetir": the web's long
      // weekdays label would push the row past the screen.
      label: p.key === "weekdays" ? "Dias úteis (seg. a sex.)" : p.label,
    })),
  ]

  function change(next: EventInput) {
    setValues(next)
    if (Object.keys(errors).length) setErrors(validateEvent(next))
  }

  function close() {
    if (!dirty) {
      router.back()
      return
    }
    ActionSheetIOS.showActionSheetWithOptions(
      {
        options: ["Descartar alterações", "Continuar editando"],
        destructiveButtonIndex: 0,
        cancelButtonIndex: 1,
      },
      (index) => {
        if (index === 0) router.back()
      }
    )
  }

  function useTemplate(id: string) {
    const template = templates.data?.find((t) => t.id === id)
    if (!template) {
      // "Nenhum": what the template wrote stays, as plain text to edit.
      if (rendered) {
        setValues({
          ...values,
          title: rendered.title,
          description: rendered.description,
        })
      }
      setApplied(null)
      setFields({})
      return
    }
    void Haptics.selectionAsync()
    const next = applyTemplate(template)
    setApplied(next)
    setFields({})
    const calendarOk = writable.some((c) => c.id === template.calendarId)
    change({
      ...values,
      calendarId:
        calendarOk && template.calendarId
          ? template.calendarId
          : values.calendarId,
    })
  }

  async function save() {
    const input: EventInput = {
      ...values,
      title: (rendered?.title ?? values.title).trim(),
      description: (rendered?.description ?? values.description).trim(),
      links: cleanLinks(values.links),
      ...(applied ? { templateId: applied.template.id } : {}),
    }
    const found = validateEvent(input)
    setErrors(found)
    if (Object.keys(found).length) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
      // The other messages sit further down, where the keyboard would cover them.
      if (found.title) titleInput.current?.focus()
      else Keyboard.dismiss()
      return
    }

    const done = (message: string) => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      setLastCalendar(input.calendarId)
      router.back()
      toast({ message })
    }

    if (editing && source) {
      let scope: "this" | "following" | "all" | undefined
      if (source.series) {
        const chosen = await askSeriesScope({
          title: "Salvar evento repetido",
          onlyWide: needsWideScope(initial, input),
        })
        if (!chosen) return
        scope = chosen
      }
      update.mutate(
        { event: source, values: input, scope },
        { onSuccess: () => done("Evento salvo"), onError: showSaveError }
      )
      return
    }
    create.mutate(input, {
      onSuccess: () => done("Evento criado"),
      onError: showSaveError,
    })
  }

  const lastDay = values.allDay ? addDays(values.end, -1) : values.end

  return (
    <>
      <Stack.Screen
        options={{
          headerShown: true,
          title: editing
            ? "Editar evento"
            : duplicate
              ? "Duplicar evento"
              : "Novo evento",
          // A swipe down must not throw changes away silently.
          gestureEnabled: !dirty,
          // react-navigation takes header buttons as render functions.
          // oxlint-disable-next-line react/no-unstable-nested-components -- a render prop of the native header, not a component tree
          headerLeft: () => <HeaderButton label="Cancelar" onPress={close} />,
          // oxlint-disable-next-line react/no-unstable-nested-components -- a render prop of the native header, not a component tree
          headerRight: () =>
            pending ? (
              <ActivityIndicator />
            ) : (
              <HeaderButton
                label={editing ? "Salvar" : "Adicionar"}
                strong
                onPress={() => void save()}
              />
            ),
        }}
      />
      <KeyboardAwareScrollView
        // The iOS 26 header is glass floating over the content: start below it.
        contentInsetAdjustmentBehavior="automatic"
        bottomOffset={24}
        keyboardShouldPersistTaps="handled"
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={styles.content}
      >
        {offerTemplates ? (
          <ListSection>
            <ListRow
              title="Modelo"
              trailing={
                <>
                  <MenuPicker
                    options={[
                      { value: "", label: "Nenhum" },
                      ...(templates.data ?? []).map((t) => ({
                        value: t.id,
                        label: t.name,
                      })),
                    ]}
                    value={applied?.template.id ?? ""}
                    onChange={useTemplate}
                    label="Modelo"
                  />
                </>
              }
            />
          </ListSection>
        ) : null}

        {applied && rendered ? (
          <View style={[styles.titleCard, { backgroundColor: colors.card }]}>
            <Txt
              variant="title"
              numberOfLines={3}
              accessibilityLabel={`Título: ${rendered.title}`}
            >
              {rendered.title}
            </Txt>
            <Txt variant="footnote" tone="muted">
              Do modelo “{applied.template.name}”. Preencha os campos abaixo.
            </Txt>
          </View>
        ) : null}

        {applied && applied.fields.length > 0 ? (
          <ListSection footer="Campos deixados em branco saem do texto.">
            {applied.fields.map((field) => (
              <View key={field.name} style={styles.fieldRow}>
                <Txt variant="footnote" tone="muted" numberOfLines={1}>
                  {field.name}
                </Txt>
                <TextInput
                  value={fields[field.name] ?? ""}
                  onChangeText={(text) =>
                    setFields({ ...fields, [field.name]: text })
                  }
                  placeholder={field.list ? "Um item por linha" : "Preencher"}
                  placeholderTextColor={colors.ring}
                  multiline={field.list}
                  accessibilityLabel={field.name}
                  style={[styles.fieldInput, { color: colors.foreground }]}
                />
              </View>
            ))}
          </ListSection>
        ) : null}

        <View
          style={[
            styles.titleCard,
            { backgroundColor: colors.card },
            applied ? styles.hidden : null,
          ]}
        >
          <TextInput
            ref={titleInput}
            value={values.title}
            onChangeText={(title) => change({ ...values, title })}
            placeholder="Título"
            placeholderTextColor={colors.ring}
            autoFocus={!editing}
            returnKeyType="done"
            maxLength={200}
            accessibilityLabel="Título"
            style={[styles.titleInput, { color: colors.foreground }]}
            selectionColor={colors.foreground}
          />
          {errors.title ? (
            <Txt
              variant="footnote"
              tone="destructive"
              accessibilityRole="alert"
            >
              {errors.title}
            </Txt>
          ) : null}
        </View>

        <ListSection>
          <ListRow
            title="Calendário"
            trailing={
              <>
                <View style={styles.calendarValue}>
                  {calendar ? (
                    <View
                      style={[
                        styles.dot,
                        { backgroundColor: colorOf(calendar).solid },
                      ]}
                    />
                  ) : null}
                  <MenuPicker
                    options={writable.map((c) => ({
                      value: c.id,
                      label:
                        c.visibility === "private"
                          ? `${c.name} (só eu)`
                          : c.name,
                    }))}
                    value={values.calendarId}
                    onChange={(calendarId) => change({ ...values, calendarId })}
                    label="Calendário"
                  />
                </View>
              </>
            }
          />
        </ListSection>

        <ListSection footer={errors.time}>
          <ListRow
            title="Dia todo"
            trailing={
              <>
                <NativeSwitch
                  label="Dia todo"
                  value={values.allDay}
                  onValueChange={(allDay) =>
                    change(toggleAllDay(values, allDay))
                  }
                />
              </>
            }
          />
          <ListRow
            title="Início"
            trailing={
              <>
                <NativeDate
                  label="Início"
                  value={values.start}
                  withTime={!values.allDay}
                  onChange={(date) =>
                    change(
                      moveStart(values, values.allDay ? startOfDay(date) : date)
                    )
                  }
                />
              </>
            }
          />
          <ListRow
            title="Fim"
            trailing={
              <>
                <NativeDate
                  label="Fim"
                  value={lastDay}
                  withTime={!values.allDay}
                  onChange={(date) => change(moveEnd(values, date))}
                />
              </>
            }
          />
          <ListRow
            title="Repetir"
            trailing={
              <>
                <MenuPicker
                  label="Repetir"
                  options={repeatOptions}
                  value={preset?.key ?? "custom"}
                  onChange={(key) => {
                    if (key === "custom") return
                    const chosen = presets.find((p) => p.key === key)
                    change({ ...values, recurrence: chosen?.rule ?? null })
                  }}
                />
              </>
            }
          />
        </ListSection>

        <ListSection footer={errors.links}>
          {[
            ...values.links,
            ...(values.links.length < MAX_LINKS ? [""] : []),
          ].map((link, index) => (
            <TextInput
              // Rows are positional: the last one is always the empty "add" row.
              // oxlint-disable-next-line react/no-array-index-key
              key={index}
              value={link}
              onChangeText={(text) => {
                // The last row is the empty "add" row; a cleared row goes away.
                const links = [...values.links]
                links[index] = text
                change({ ...values, links: links.filter((l) => l !== "") })
              }}
              placeholder={
                index === 0 ? "Link da reunião ou documento" : "Outro link"
              }
              placeholderTextColor={colors.ring}
              keyboardType="url"
              textContentType="URL"
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel={`Link ${index + 1}`}
              style={[styles.rowInput, { color: colors.foreground }]}
            />
          ))}
        </ListSection>

        {applied && rendered ? (
          rendered.description ? (
            <ListSection>
              <Txt variant="callout" tone="muted" style={styles.preview}>
                {rendered.description}
              </Txt>
            </ListSection>
          ) : null
        ) : (
          <ListSection>
            <TextInput
              value={values.description}
              onChangeText={(description) => change({ ...values, description })}
              placeholder="Descrição"
              placeholderTextColor={colors.ring}
              multiline
              maxLength={5000}
              accessibilityLabel="Descrição"
              style={[
                styles.rowInput,
                styles.description,
                { color: colors.foreground },
              ]}
            />
          </ListSection>
        )}
      </KeyboardAwareScrollView>
    </>
  )
}

/**
 * A system alert: a message in the form can be scrolled away or sit behind the
 * keyboard, and the save would look like a button that does nothing.
 */
function showSaveError(error: Error) {
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
  Alert.alert(
    "O evento não foi salvo",
    errorMessage(error, "Tente novamente. O que você preencheu continua aqui.")
  )
}

function HeaderButton({
  label,
  onPress,
  strong,
}: {
  label: string
  onPress: () => void
  strong?: boolean
}) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={12}
      accessibilityRole="button"
      style={styles.headerButton}
    >
      <Txt variant={strong ? "headline" : "body"}>{label}</Txt>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  content: { padding: 16, gap: 20, paddingBottom: 48 },
  titleCard: {
    borderRadius: radius.xl,
    borderCurve: "continuous",
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 4,
  },
  titleInput: {
    fontFamily: fonts.displaySemibold,
    fontSize: 22,
    lineHeight: 28,
    minHeight: 40,
  },
  calendarValue: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  rowInput: {
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontFamily: fonts.sans,
    fontSize: 17,
  },
  description: { minHeight: 120, textAlignVertical: "top" },
  hidden: { display: "none" },
  // A template field: its name above what is typed, so a filled one still says what it is.
  fieldRow: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8, gap: 2 },
  fieldInput: {
    fontFamily: fonts.sans,
    fontSize: 17,
    minHeight: 26,
    padding: 0,
  },
  preview: { padding: 16, lineHeight: 22 },
  headerButton: { paddingHorizontal: 4 },
})
