import { useCallback, useEffect, useId, useRef, useState } from "react"
import { useNavigate } from "@tanstack/react-router"
import { zodResolver } from "@hookform/resolvers/zod"
import { IconAlignLeft } from "@tabler/icons-react"
import {
  recurrenceRuleSchema,
  sameRule,
  type RecurrenceRule,
} from "api/calendar-recurrence"
import {
  EVENT_DESCRIPTION_MAX,
  EVENT_TITLE_MAX,
  MAXIMUM_EVENT_DAYS,
  MAXIMUM_EVENT_LINKS,
} from "api/calendar-shared"
import { useForm, useWatch, type Control } from "react-hook-form"
import { z } from "zod"

import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import { SubmitButton } from "@/components/auth/submit-button"
import {
  defaultCalendarId,
  rememberCalendar,
} from "@/components/calendar/event-sheet/calendar-memory"
import { CalendarPicker } from "@/components/calendar/event-sheet/calendar-picker"
import { DeleteAction } from "@/components/calendar/event-sheet/delete-action"
import type { EventDraft } from "@/components/calendar/event-sheet/event-draft"
import {
  FrameClose,
  FrameTitle,
} from "@/components/calendar/event-sheet/frame-controls"
import { HeaderWash } from "@/components/calendar/event-sheet/event-sheet-frame"
import {
  KbdHint,
  SUBMIT_SHORTCUT,
} from "@/components/calendar/event-sheet/kbd-hint"
import { HistoryRow } from "@/components/calendar/event-sheet/history-row"
import { JoinButton } from "@/components/calendar/event-sheet/join-button"
import { FormRow } from "@/components/calendar/event-sheet/form-row"
import { LinksSection } from "@/components/calendar/event-sheet/links-section"
import { RepeatField } from "@/components/calendar/event-sheet/repeat-field"
import { useTemplateFields } from "@/components/calendar/event-sheet/template-field-state"
import {
  DroppedLinesNote,
  TemplateDescriptionField,
  TemplateTitleField,
} from "@/components/calendar/event-sheet/template-fields"
import {
  AppliedTemplate,
  TemplateSuggest,
} from "@/components/calendar/event-sheet/template-suggest"
import {
  scopesFor,
  type DeleteUndo,
} from "@/components/calendar/event-sheet/use-delete-flow"
import { useAskScope } from "@/components/calendar/event-sheet/scope-dialog"
import type { Schedule } from "@/components/calendar/event-sheet/schedule"
import { SWIPE_IGNORE } from "@/components/calendar/event-sheet/swipe-ignore"
import { WhenSection } from "@/components/calendar/event-sheet/when-section"
import { apiErrorMessage } from "@/lib/api"
import { useCreateEvent, useUpdateEvent } from "@/lib/calendar/mutations"
import { primaryMeetingLink } from "@/lib/calendar/links"
import { MS_PER_DAY, toDateKey } from "@/lib/calendar/dates"
import type {
  Calendar,
  EventInput,
  SeriesScope,
  VisibleEvent,
} from "@/lib/calendar/types"
import { outlastsItsRepeat } from "@/lib/calendar/repeat-length"
import { formatCount } from "@/lib/format"
import type { Template } from "@/lib/templates/types"
import { toast } from "@/lib/toast"

/** One sheet exists at a time; the container focuses the title by this id. */
export const EVENT_TITLE_ID = "event-sheet-title"

function buildSchema(initial: Parameters<typeof outlastsItsRepeat>[1]) {
  return z
    .object({
      calendarId: z.string().min(1, "Escolha um calendário."),
      title: z
        .string()
        .trim()
        .min(1, "Dê um título ao evento.")
        .max(
          EVENT_TITLE_MAX,
          `Use até ${EVENT_TITLE_MAX} caracteres no título.`
        ),
      description: z
        .string()
        .max(EVENT_DESCRIPTION_MAX, "A descrição está longa demais."),
      allDay: z.boolean(),
      start: z.date(),
      end: z.date(),
      links: z.array(z.string()).max(MAXIMUM_EVENT_LINKS),
      recurrence: z.custom<RecurrenceRule | null>(
        (value) =>
          value === null || recurrenceRuleSchema.safeParse(value).success,
        "Confira a repetição do evento."
      ),
    })
    .refine((value) => value.end.getTime() > value.start.getTime(), {
      message: "O fim precisa ser depois do início.",
      path: ["end"],
    })
    .refine(
      (value) =>
        value.recurrence?.ends.kind !== "until" ||
        value.recurrence.ends.date >= toDateKey(value.start),
      {
        message: "A repetição não pode terminar antes do evento.",
        path: ["recurrence"],
      }
    )
    .refine(
      (value) =>
        value.end.getTime() - value.start.getTime() <=
        MAXIMUM_EVENT_DAYS * MS_PER_DAY,
      {
        message: `O evento pode durar no máximo ${MAXIMUM_EVENT_DAYS} dias.`,
        path: ["end"],
      }
    )
    .refine((value) => !outlastsItsRepeat(value, initial), {
      message:
        "A duração do evento precisa ser menor que o intervalo de repetição.",
      path: ["end"],
    })
}

type Schema = ReturnType<typeof buildSchema>
type Input = z.input<Schema>
type Output = z.output<Schema>

/** What the form starts from; the container builds it for create and edit. */
export type FormInitial = {
  title: string
  description: string
  calendarId?: string
  schedule: Schedule
  links: string[]
  recurrence: RecurrenceRule | null
  /** A template to apply as soon as the form opens (create only). */
  templateId?: string
}

const SAVED: Record<SeriesScope, string> = {
  this: "Alterações salvas",
  following: "Salvo neste e nos seguintes",
  all: "Salvo em todos os eventos",
}

/** Only this field re-renders as the description grows past the warning. */
function DescriptionCount({ control }: { control: Control<Input> }) {
  const length = useWatch({ control, name: "description" }).length
  if (length < EVENT_DESCRIPTION_MAX * 0.9) return null
  return (
    <p
      aria-live="polite"
      className={cn(
        "mt-1 text-right text-xs text-muted-foreground tabular-nums",
        length >= EVENT_DESCRIPTION_MAX && "text-destructive"
      )}
    >
      {formatCount(length)} / {formatCount(EVENT_DESCRIPTION_MAX)}
    </p>
  )
}

/**
 * Create and edit share this form. Typing in the title re-renders nothing
 * (the field is uncontrolled); dates, times and the calendar are watched, and
 * they are what the grid's ghost block follows.
 */
export function EventForm({
  mode,
  event,
  initial,
  calendars,
  onDraftChange,
  onDirtyChange,
  onClose,
  onRequestClose,
  onRestore,
}: {
  mode: "create" | "edit"
  event?: VisibleEvent
  initial: FormInitial
  calendars: readonly Calendar[]
  onDraftChange: (draft: EventDraft) => void
  onDirtyChange: (dirty: boolean) => void
  /** Leave without asking: it was saved, deleted or discarded. */
  onClose: () => void
  /** Leave if nothing is lost, else ask first. */
  onRequestClose: () => void
  onRestore: (undo: DeleteUndo) => void
}) {
  const fieldId = useId()
  const create = useCreateEvent()
  const update = useUpdateEvent()
  const askScope = useAskScope()
  const navigate = useNavigate()
  const isCreate = mode === "create"

  // Editing keeps what it started from: an old series that already repeats
  // faster than it lasts can still be retitled.
  const [schema] = useState(() =>
    buildSchema(
      isCreate
        ? null
        : {
            start: initial.schedule.start,
            end: initial.schedule.end,
            allDay: initial.schedule.allDay,
            recurrence: initial.recurrence,
          }
    )
  )
  const [baseResolver] = useState(() => zodResolver(schema))
  // With a template in use, the saved title and description are the engine's
  // (empty spots dropped); the schema checks those, not the raw field text.
  const finalRef = useRef<() => { title: string; description: string } | null>(
    () => null
  )
  const form = useForm<Input, unknown, Output>({
    resolver: (values, context, options) =>
      baseResolver({ ...values, ...finalRef.current?.() }, context, options),
    defaultValues: {
      calendarId: initial.calendarId || defaultCalendarId(calendars),
      title: initial.title,
      description: initial.description,
      allDay: initial.schedule.allDay,
      start: initial.schedule.start,
      end: initial.schedule.end,
      links: initial.links,
      recurrence: initial.recurrence,
    },
  })
  const { control, register, setValue, handleSubmit } = form
  const { errors, isDirty, isSubmitting, isSubmitted } = form.formState

  const [start, end, allDay, calendarId, links, recurrence] = useWatch({
    control,
    name: ["start", "end", "allDay", "calendarId", "links", "recurrence"],
  })
  const calendar = calendars.find((item) => item.id === calendarId)

  const tf = useTemplateFields({
    onText: (side, text) => setValue(side, text, { shouldDirty: true }),
  })
  const [applied, setApplied] = useState<Template | null>(null)
  const [calendarNote, setCalendarNote] = useState<string | null>(null)
  // What the form held before the first template, for "Desfazer".
  const before = useRef<{
    title: string
    description: string
    calendarId: string
  } | null>(null)
  // What the form held right after the template went in (see `reportDirty`).
  const applyBaseline = useRef<typeof before.current>(null)
  useEffect(() => {
    finalRef.current = () => (applied ? tf.finalize(applied.name) : null)
  })

  function applyTemplate(template: Template) {
    const values = form.getValues()
    before.current ??= {
      // A "/query" is not a title worth bringing back.
      title: values.title.startsWith("/") ? "" : values.title,
      description: values.description,
      calendarId: values.calendarId,
    }
    tf.apply(template)
    setApplied(template)
    const target = calendars.find((item) => item.id === template.calendarId)
    if (target) {
      setValue("calendarId", target.id, { shouldDirty: true })
      setCalendarNote(null)
    } else if (template.calendarId) {
      const kept = calendars.find((item) => item.id === values.calendarId)
      setCalendarNote(
        `Calendário do modelo indisponível — usando ${kept?.name ?? "outro calendário"}`
      )
    }
    // Applying alone is not a change worth confirming a discard for.
    const now = form.getValues()
    applyBaseline.current = {
      title: now.title,
      description: now.description,
      calendarId: now.calendarId,
    }
    reportDirty()
  }

  // "Criar modelo": leave through the sheet's own close path (a real draft
  // asks before it is lost and stays here), then open Modelos. A "/query"
  // typed only to find a template is not a draft.
  function createTemplate() {
    const draft = Object.keys(form.formState.dirtyFields).some(
      (key) => key !== "title" || !form.getValues("title").startsWith("/")
    )
    if (draft && form.formState.isDirty) {
      onRequestClose()
      return
    }
    onClose()
    void navigate({ to: "/settings/templates" })
  }

  function undoTemplate() {
    const saved = before.current
    before.current = null
    applyBaseline.current = null
    tf.reset()
    setApplied(null)
    setCalendarNote(null)
    if (saved) {
      const options = { shouldDirty: true }
      setValue("title", saved.title, options)
      setValue("description", saved.description, options)
      setValue("calendarId", saved.calendarId, options)
    }
    tf.titleRef.current?.focus()
  }

  // Dirty, except while all that changed is what a template put in.
  const report = () => {
    const base = applyBaseline.current
    let dirty = form.formState.isDirty
    if (dirty && base) {
      const now = form.getValues()
      const same =
        now.title === base.title &&
        now.description === base.description &&
        now.calendarId === base.calendarId
      const onlyTemplate = Object.keys(form.formState.dirtyFields).every(
        (key) =>
          key === "title" || key === "description" || key === "calendarId"
      )
      if (same && onlyTemplate) dirty = false
    }
    onDirtyChange(dirty)
  }
  const reportRef = useRef(report)
  useEffect(() => {
    reportRef.current = report
  })
  function reportDirty() {
    reportRef.current()
  }
  useEffect(() => {
    return form.subscribe({
      formState: { values: true, isDirty: true, dirtyFields: true },
      callback: () => reportRef.current(),
    })
  }, [form])

  useEffect(() => {
    if (isCreate) onDraftChange({ start, end, allDay, calendarId })
  }, [isCreate, start, end, allDay, calendarId, onDraftChange])

  const setSchedule = useCallback(
    (next: Schedule) => {
      const options = { shouldDirty: true, shouldValidate: isSubmitted }
      setValue("start", next.start, options)
      setValue("end", next.end, options)
      setValue("allDay", next.allDay, options)
    },
    [setValue, isSubmitted]
  )

  const setRecurrence = useCallback(
    (next: RecurrenceRule | null) =>
      setValue("recurrence", next, {
        shouldDirty: true,
        shouldValidate: isSubmitted,
      }),
    [setValue, isSubmitted]
  )

  /** Which occurrences an edit reaches; `null` when the person backs out. */
  async function chooseScope(values: Output): Promise<SeriesScope | null> {
    if (!event?.series) return "all"
    // Only the series itself can change its calendar or its rule.
    const wholeSeries =
      values.calendarId !== event.calendarId ||
      !sameRule(values.recurrence, event.series.rule)
    const allowed = scopesFor(event).filter(
      (scope) => !wholeSeries || scope !== "this"
    )
    return askScope({ action: "edit", allowed })
  }

  async function onSubmit(values: Output) {
    const input: EventInput = {
      calendarId: values.calendarId,
      title: values.title,
      description: values.description.trim(),
      allDay: values.allDay,
      links: values.links,
      start: values.start,
      end: values.end,
      recurrence: values.recurrence,
      ...(isCreate && applied ? { templateId: applied.id } : {}),
    }

    // A series asks first; backing out leaves the form as it is.
    let scope: SeriesScope | undefined
    if (!isCreate && event?.series) {
      const picked = await chooseScope(values)
      if (!picked) return
      scope = picked
    }

    try {
      if (isCreate) await create.mutateAsync(input)
      else if (event) {
        await update.mutateAsync({
          ...input,
          id: event.id,
          eventId: event.eventId,
          scope,
          occurrence: event.series?.occurrence,
        })
      }
    } catch (error) {
      toast.error(
        apiErrorMessage(
          error,
          "Não foi possível salvar o evento. Tente de novo."
        )
      )
      return
    }

    if (isCreate) rememberCalendar(values.calendarId)
    toast.success(
      isCreate
        ? "Evento criado"
        : (SAVED[scope ?? "this"] ?? "Alterações salvas")
    )
    onClose()
  }

  const submit = handleSubmit(onSubmit)
  const meeting =
    !isCreate && event ? primaryMeetingLink(event.links) : undefined
  const titleError = errors.title?.message
  const titleProps = register("title")

  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- ⌘/Ctrl+Enter is a shortcut for the whole form, not a control
    <form
      noValidate
      onSubmit={submit}
      onKeyDown={(keyboardEvent) => {
        // Cmd/Ctrl+Enter submits from any field of the sheet.
        if (
          (keyboardEvent.metaKey || keyboardEvent.ctrlKey) &&
          keyboardEvent.key === "Enter"
        ) {
          keyboardEvent.preventDefault()
          if (!isSubmitting) void submit()
        }
      }}
      className="flex min-h-0 flex-1 flex-col"
    >
      <header className="relative shrink-0">
        <HeaderWash color={calendar?.color ?? null} />
        <div className="relative flex flex-col gap-2 px-4 pt-3 pb-3 sm:px-6 sm:pt-4">
          <div className="flex min-h-9 items-center justify-between gap-2">
            <FrameTitle className="text-muted-foreground">
              {isCreate ? "Novo evento" : "Editar evento"}
            </FrameTitle>
            <FrameClose className="-mr-2 sm:-mr-3" />
          </div>

          <div>
            <label htmlFor={EVENT_TITLE_ID} className="sr-only">
              Título
            </label>
            <TemplateTitleField
              store={tf.store}
              id={EVENT_TITLE_ID}
              placeholder="Adicionar título"
              autoComplete="off"
              enterKeyHint="done"
              maxLength={EVENT_TITLE_MAX}
              aria-invalid={titleError ? true : undefined}
              aria-describedby={
                titleError ? `${EVENT_TITLE_ID}-error` : undefined
              }
              {...titleProps}
            />
            <p
              id={`${EVENT_TITLE_ID}-error`}
              role="alert"
              className="text-xs text-destructive empty:hidden"
            >
              {titleError ? (
                <span className="inline-block animate-message-in">
                  {titleError}
                </span>
              ) : null}
            </p>
            {isCreate ? (
              <>
                <TemplateSuggest
                  inputRef={tf.titleRef}
                  applied={applied}
                  preselect={initial.templateId}
                  onApply={applyTemplate}
                  onCreate={createTemplate}
                />
                {applied ? (
                  <AppliedTemplate template={applied} onUndo={undoTemplate} />
                ) : null}
              </>
            ) : null}
          </div>

          {meeting ? <JoinButton href={meeting} /> : null}
        </div>
      </header>

      <div
        data-event-scroll
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-4 py-3 sm:px-6"
      >
        <WhenSection
          schedule={{ start, end, allDay }}
          onChange={setSchedule}
          error={errors.end?.message}
        />

        <div>
          <RepeatField
            value={recurrence}
            onChange={setRecurrence}
            start={start}
            allDay={allDay}
          />
          <p
            role="alert"
            className="pl-8 text-xs text-destructive empty:hidden"
          >
            {errors.recurrence?.message ? (
              <span className="mt-1 inline-block animate-message-in">
                {errors.recurrence.message}
              </span>
            ) : null}
          </p>
        </div>

        <div>
          <CalendarPicker
            id={`${fieldId}-calendar`}
            calendars={calendars}
            value={calendarId}
            error={errors.calendarId?.message}
            onChange={(next) => {
              setCalendarNote(null)
              setValue("calendarId", next, {
                shouldDirty: true,
                shouldValidate: isSubmitted,
              })
            }}
          />
          {calendarNote ? (
            <p
              aria-live="polite"
              className="animate-quiet-fade pl-8 text-xs text-muted-foreground"
            >
              {calendarNote}
            </p>
          ) : null}
        </div>

        <FormRow icon={<IconAlignLeft aria-hidden className="size-5" />}>
          <TemplateDescriptionField
            store={tf.store}
            aria-label="Descrição"
            placeholder="Adicionar descrição"
            maxLength={EVENT_DESCRIPTION_MAX}
            {...register("description")}
            {...SWIPE_IGNORE}
          />
          <DescriptionCount control={control} />
        </FormRow>

        <DroppedLinesNote store={tf.store} />

        <LinksSection
          links={links}
          onChange={(next) =>
            setValue("links", next, {
              shouldDirty: true,
              shouldValidate: isSubmitted,
            })
          }
        />

        {/* Only an event that exists has a history; bleeds to the bottom. */}
        {!isCreate && event ? (
          <HistoryRow event={event} className="-mb-3" />
        ) : null}
      </div>

      <footer className="flex shrink-0 items-center gap-2 border-t bg-card px-4 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] sm:px-6 sm:pb-3">
        {isCreate ? (
          <>
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="h-11 rounded-lg px-4"
              disabled={isSubmitting}
              onClick={onRequestClose}
            >
              Cancelar
            </Button>
            <SubmitButton
              aria-keyshortcuts={SUBMIT_SHORTCUT}
              pending={isSubmitting}
              className="flex-1 sm:ml-auto sm:w-auto sm:flex-none sm:px-4"
            >
              Criar evento
              <KbdHint />
            </SubmitButton>
          </>
        ) : (
          <>
            {event?.canDelete ? (
              <DeleteAction
                event={event}
                onDone={onClose}
                onRestore={onRestore}
              />
            ) : null}
            <SubmitButton
              aria-keyshortcuts={SUBMIT_SHORTCUT}
              pending={isSubmitting}
              disabled={!isDirty}
              className="ml-auto flex-1 sm:w-auto sm:flex-none sm:px-4"
            >
              Salvar
              <KbdHint />
            </SubmitButton>
          </>
        )}
      </footer>
    </form>
  )
}
