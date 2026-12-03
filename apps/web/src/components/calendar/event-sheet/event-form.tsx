import { useCallback, useEffect, useId } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { IconAlignLeft } from "@tabler/icons-react"
import {
  EVENT_DESCRIPTION_MAX,
  EVENT_TITLE_MAX,
  MAXIMUM_EVENT_DAYS,
  MAXIMUM_EVENT_LINKS,
} from "api/calendar-shared"
import { useForm, useWatch, type Control } from "react-hook-form"
import { z } from "zod"

import { Button } from "@workspace/ui/components/button"
import { Textarea } from "@workspace/ui/components/textarea"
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
  HeaderWash,
} from "@/components/calendar/event-sheet/event-sheet-frame"
import { JoinButton } from "@/components/calendar/event-sheet/join-button"
import { FormRow } from "@/components/calendar/event-sheet/form-row"
import { LinksSection } from "@/components/calendar/event-sheet/links-section"
import type { Schedule } from "@/components/calendar/event-sheet/schedule"
import { SWIPE_IGNORE } from "@/components/calendar/event-sheet/swipe-ignore"
import { WhenSection } from "@/components/calendar/event-sheet/when-section"
import { apiErrorMessage } from "@/lib/api"
import { useCreateEvent, useUpdateEvent } from "@/lib/calendar/mutations"
import { primaryMeetingLink } from "@/lib/calendar/links"
import type { Calendar, EventInput, VisibleEvent } from "@/lib/calendar/types"
import { toast } from "@/lib/toast"

const MS_PER_DAY = 86_400_000

/** One sheet exists at a time; the container focuses the title by this id. */
export const EVENT_TITLE_ID = "event-sheet-title"

const schema = z
  .object({
    calendarId: z.string().min(1, "Escolha um calendário."),
    title: z
      .string()
      .trim()
      .min(1, "Dê um título ao evento.")
      .max(EVENT_TITLE_MAX, `Use até ${EVENT_TITLE_MAX} caracteres no título.`),
    description: z
      .string()
      .max(EVENT_DESCRIPTION_MAX, "A descrição está longa demais."),
    allDay: z.boolean(),
    start: z.date(),
    end: z.date(),
    links: z.array(z.string()).max(MAXIMUM_EVENT_LINKS),
  })
  .refine((value) => value.end.getTime() > value.start.getTime(), {
    message: "O fim precisa ser depois do início.",
    path: ["end"],
  })
  .refine(
    (value) =>
      value.end.getTime() - value.start.getTime() <=
      MAXIMUM_EVENT_DAYS * MS_PER_DAY,
    {
      message: `O evento pode durar no máximo ${MAXIMUM_EVENT_DAYS} dias.`,
      path: ["end"],
    }
  )

type Input = z.input<typeof schema>
type Output = z.output<typeof schema>

/** What the form starts from; the container builds it for create and edit. */
export type FormInitial = {
  title: string
  description: string
  calendarId?: string
  schedule: Schedule
  links: string[]
}

const IS_MAC =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad/i.test(navigator.userAgent)
const SUBMIT_HINT = IS_MAC ? "⌘↵" : "Ctrl ↵"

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
      {length.toLocaleString("pt-BR")} /{" "}
      {EVENT_DESCRIPTION_MAX.toLocaleString("pt-BR")}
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
  onRestore: (input: EventInput) => void
}) {
  const fieldId = useId()
  const create = useCreateEvent()
  const update = useUpdateEvent()
  const isCreate = mode === "create"

  const form = useForm<Input, unknown, Output>({
    resolver: zodResolver(schema),
    defaultValues: {
      calendarId: initial.calendarId ?? defaultCalendarId(calendars),
      title: initial.title,
      description: initial.description,
      allDay: initial.schedule.allDay,
      start: initial.schedule.start,
      end: initial.schedule.end,
      links: initial.links,
    },
  })
  const { control, register, setValue, handleSubmit } = form
  const { errors, isDirty, isSubmitting, isSubmitted } = form.formState

  const [start, end, allDay, calendarId, links] = useWatch({
    control,
    name: ["start", "end", "allDay", "calendarId", "links"],
  })
  const calendar = calendars.find((item) => item.id === calendarId)

  useEffect(() => {
    onDirtyChange(isDirty)
  }, [isDirty, onDirtyChange])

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

  async function onSubmit(values: Output) {
    const input: EventInput = {
      calendarId: values.calendarId,
      title: values.title,
      description: values.description.trim(),
      allDay: values.allDay,
      links: values.links,
      start: values.start,
      end: values.end,
    }

    try {
      if (isCreate) await create.mutateAsync(input)
      else if (event) await update.mutateAsync({ ...input, id: event.id })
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
    toast.success(isCreate ? "Evento criado" : "Alterações salvas")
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
            <input
              id={EVENT_TITLE_ID}
              type="text"
              placeholder="Adicionar título"
              autoComplete="off"
              enterKeyHint="done"
              maxLength={EVENT_TITLE_MAX}
              aria-invalid={titleError ? true : undefined}
              aria-describedby={
                titleError ? `${EVENT_TITLE_ID}-error` : undefined
              }
              className="w-full min-w-0 bg-transparent font-display text-[22px]! leading-tight font-medium tracking-tight outline-none placeholder:text-muted-foreground/60 sm:text-2xl!"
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
          quickDurations={isCreate}
        />
        {errors.end?.message ? (
          <p role="alert" className="-mt-2 pl-8 text-xs text-destructive">
            {errors.end.message}
          </p>
        ) : null}

        <CalendarPicker
          id={`${fieldId}-calendar`}
          calendars={calendars}
          value={calendarId}
          error={errors.calendarId?.message}
          onChange={(next) =>
            setValue("calendarId", next, {
              shouldDirty: true,
              shouldValidate: isSubmitted,
            })
          }
        />

        <FormRow icon={<IconAlignLeft aria-hidden className="size-5" />}>
          <Textarea
            aria-label="Descrição"
            placeholder="Adicionar descrição"
            maxLength={EVENT_DESCRIPTION_MAX}
            className="max-h-64 min-h-[4.5rem] rounded-lg px-3 py-2.5"
            {...register("description")}
            {...SWIPE_IGNORE}
          />
          <DescriptionCount control={control} />
        </FormRow>

        <LinksSection
          links={links}
          onChange={(next) =>
            setValue("links", next, {
              shouldDirty: true,
              shouldValidate: isSubmitted,
            })
          }
        />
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
              pending={isSubmitting}
              className="flex-1 sm:ml-auto sm:w-auto sm:flex-none sm:px-4"
            >
              Criar evento
              <Hint />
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
              pending={isSubmitting}
              disabled={!isDirty}
              className="ml-auto flex-1 sm:w-auto sm:flex-none sm:px-4"
            >
              Salvar
              <Hint />
            </SubmitButton>
          </>
        )}
      </footer>
    </form>
  )
}

/** The shortcut, only where there is a keyboard to press it on. */
function Hint() {
  return (
    <kbd
      aria-hidden
      className="ml-2 hidden rounded bg-primary-foreground/15 px-1.5 py-0.5 font-mono text-[11px] leading-none font-normal text-primary-foreground/80 pointer-fine:md:inline"
    >
      {SUBMIT_HINT}
    </kbd>
  )
}
