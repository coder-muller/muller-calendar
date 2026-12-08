import {
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type KeyboardEvent,
  type RefObject,
} from "react"
import { IconAlignLeft, IconClock } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import { useIsMobile } from "@workspace/ui/hooks/use-mobile"

import { SubmitButton } from "@/components/auth/submit-button"
import { CalendarPicker } from "@/components/calendar/event-sheet/calendar-picker"
import {
  FrameClose,
  EventSheetFrame,
  FrameTitle,
  HeaderWash,
} from "@/components/calendar/event-sheet/event-sheet-frame"
import { FormRow } from "@/components/calendar/event-sheet/form-row"
import {
  KbdHint,
  SUBMIT_SHORTCUT,
} from "@/components/calendar/event-sheet/kbd-hint"
import { formatDuration, formatTimeRange } from "@/lib/calendar/dates"
import type { Calendar } from "@/lib/calendar/types"
import { toast } from "@/lib/toast"

import {
  WEEK_START,
  writableCalendars,
  type ProtoData,
  type ProtoEvent,
} from "./data"
import {
  FieldInput,
  FieldTextarea,
  selectRange,
  type Field,
} from "./field-input"
import {
  droppedLines,
  edit,
  finalize,
  listKey,
  plainState,
  rangesOf,
  templateState,
  type EditorState,
  type Side,
  type Template,
} from "./model"

/** One sheet exists at a time; focus goes to the title by this id. */
export const EVENT_TITLE_ID = "proto-event-title"

/** A free slot of the week the person clicked: starts here, lasts 1 h. */
export type Slot = {
  /** Changes on every opening: the form starts over. */
  id: number
  /** 0 = Monday. */
  day: number
  /** Minutes since midnight. */
  from: number
}

/** What a variant's template UI gets to read and call. */
export type TemplateUiApi = {
  /** The space's templates, as given by the data set. */
  templates: readonly Template[]
  /** Calendars the viewer can create events in. */
  calendars: readonly Calendar[]
  /** Every calendar of the space, writable or not (for a template's dot). */
  allCalendars: readonly Calendar[]
  /** Whether the viewer may create or edit templates. */
  canManage: boolean
  /** Phone-sized: use a Drawer instead of a Popover. */
  mobile: boolean
  /** The template in use, if any. */
  applied: Template | null
  /** The title as shown; the highlighted spots included. */
  title: string
  /** True once the person typed a title that is not from a template. */
  hasTyped: boolean
  /**
   * Prefill title, description and calendar and select the first spot. The
   * blank state (before the first template) is remembered for `clear`.
   */
  apply: (template: Template) => void
  /** "Desfazer modelo": back to the blank state from before `apply`. */
  clear: () => void
  /** Selects the first spot waiting for a value (title first); else the title. */
  focusFirstSpot: () => void
  /** The title input, to focus or to anchor a popover on. */
  titleRef: RefObject<HTMLInputElement | null>
}

/** What a variant plugs into the sheet. */
export type SheetSlots = {
  /** Rendered right below the "Novo evento" row and above the title. */
  templateUi?: ComponentType<{ api: TemplateUiApi }>
  /** Rendered right below the title (suggestions, hints). */
  titleAddon?: ComponentType<{ api: TemplateUiApi }>
  /**
   * Sees the title's keys first (arrows, Enter); `preventDefault()` keeps the
   * field from handling the key.
   */
  onTitleKeyDown?: (event: KeyboardEvent<Field>, api: TemplateUiApi) => void
}

export type EventSheetProps = SheetSlots & {
  data: ProtoData
  /** The clicked slot; `null` closes the sheet. */
  slot: Slot | null
  onClose: () => void
  onCreate: (event: ProtoEvent) => void
}

const SLOT_MINUTES = 60

function dayLabel(day: number) {
  const date = new Date(
    WEEK_START.getFullYear(),
    WEEK_START.getMonth(),
    WEEK_START.getDate() + day
  )
  const text = new Intl.DateTimeFormat("pt-BR", {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(date)
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function minutesToDate(day: number, minutes: number) {
  return new Date(
    WEEK_START.getFullYear(),
    WEEK_START.getMonth(),
    WEEK_START.getDate() + day,
    Math.floor(minutes / 60),
    minutes % 60
  )
}

function Form({
  data,
  slot,
  onClose,
  onCreate,
  templateUi: TemplateUi,
  titleAddon: TitleAddon,
  onTitleKeyDown,
}: Omit<EventSheetProps, "slot"> & { slot: Slot }) {
  const mobile = useIsMobile()
  const fieldId = useId()
  const writable = writableCalendars(data.calendars)
  const fallback =
    writable.find((item) => item.id === data.defaultCalendarId) ?? writable[0]

  const [state, setState] = useState<EditorState>(() => plainState())
  const [calendarId, setCalendarId] = useState(fallback?.id ?? "")
  const [applied, setApplied] = useState<Template | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string>()
  const blank = useRef<{ state: EditorState; calendarId: string } | null>(null)

  const titleRef = useRef<HTMLInputElement>(null)
  const descriptionRef = useRef<HTMLTextAreaElement>(null)
  // Set by apply/clear/submit: select once the new text is on screen.
  const selectNext = useRef(false)

  const titleRanges = rangesOf(state, "title")
  const descriptionRanges = rangesOf(state, "description")
  const calendar = data.calendars.find((item) => item.id === calendarId)
  // Lines of the description that stay out of the saved event.
  const dropped = droppedLines(state)

  const focusFirstSpot = useCallback(() => {
    selectNext.current = true
    setState((current) => ({ ...current }))
  }, [])

  // Runs after the render that carries the new text.
  useLayoutEffect(() => {
    if (!selectNext.current) return
    selectNext.current = false
    const title = rangesOf(state, "title").find((range) => !range.filled)
    const description = rangesOf(state, "description").find(
      (range) => !range.filled
    )
    if (title) selectRange(titleRef.current, title)
    else if (description) selectRange(descriptionRef.current, description)
    else {
      titleRef.current?.focus()
      const end = titleRef.current?.value.length ?? 0
      titleRef.current?.setSelectionRange(end, end)
    }
  })

  function apply(template: Template) {
    blank.current ??= { state, calendarId }
    const usable = writable.find((item) => item.id === template.calendarId)
    setState(templateState(template))
    setApplied(template)
    setError(undefined)
    if (usable) {
      setCalendarId(usable.id)
      setNotice(null)
    } else {
      if (fallback) setCalendarId(fallback.id)
      setNotice(
        `Calendário do modelo indisponível — usando ${fallback?.name ?? "outro calendário"}`
      )
    }
    focusFirstSpot()
  }

  function clear() {
    const saved = blank.current
    blank.current = null
    setApplied(null)
    setNotice(null)
    setError(undefined)
    setState(saved?.state ?? plainState())
    if (saved) setCalendarId(saved.calendarId)
    focusFirstSpot()
  }

  const api: TemplateUiApi = {
    templates: data.templates,
    calendars: writable,
    allCalendars: data.calendars,
    canManage: data.canManage,
    mobile,
    applied,
    title: state.text.title,
    hasTyped: !applied && state.text.title.trim() !== "",
    apply,
    clear,
    focusFirstSpot,
    titleRef,
  }

  const onEdit = (side: Side) => (text: string, caret: number) => {
    const result = edit(state, side, text, caret)
    setState(result.state)
    setError(undefined)
    return result.selection
  }

  // Enter and Backspace in a list of the description (see `listKey`).
  const onListKey = (key: "Enter" | "Backspace", from: number, to: number) => {
    const result = listKey(state, key, from, to)
    if (!result) return null
    setState(result.state)
    setError(undefined)
    return result.selection
  }

  // Tab out of the last spot of the title into the description's spots (and
  // Shift+Tab back); past the very last spot it is the normal Tab.
  const fromTitle = (direction: 1 | -1) => {
    const first = descriptionRanges[0]
    if (direction === 1 && first) {
      selectRange(descriptionRef.current, first)
      return true
    }
    return false
  }
  const fromDescription = (direction: 1 | -1) => {
    const last = titleRanges.at(-1)
    if (direction === -1 && last) {
      selectRange(titleRef.current, last)
      return true
    }
    return false
  }

  function submit() {
    // Spots left empty are fine: their lines stay out of the event.
    const { title, description } = finalize(state, applied?.name)
    if (!title) {
      setError("Dê um título ao evento.")
      titleRef.current?.focus()
      return
    }
    const target = data.calendars.find((item) => item.id === calendarId)
    if (!target) return
    onCreate({
      id: `new-${slot.id}`,
      title,
      description,
      calendar: target,
      day: slot.day,
      from: slot.from,
      to: slot.from + SLOT_MINUTES,
    })
    toast.success("Evento criado")
    onClose()
  }

  const start = minutesToDate(slot.day, slot.from)
  const end = minutesToDate(slot.day, slot.from + SLOT_MINUTES)

  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- ⌘/Ctrl+Enter is a shortcut for the whole form, not a control
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
      onKeyDown={(event) => {
        if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
          event.preventDefault()
          submit()
        }
      }}
      className="flex min-h-0 flex-1 flex-col"
    >
      <header className="relative shrink-0">
        <HeaderWash color={calendar?.color ?? null} />
        <div className="relative flex flex-col gap-2 px-4 pt-3 pb-3 sm:px-6 sm:pt-4">
          <div className="flex min-h-9 items-center justify-between gap-2">
            <FrameTitle className="text-muted-foreground">
              Novo evento
            </FrameTitle>
            <FrameClose className="-mr-2 sm:-mr-3" />
          </div>

          {TemplateUi ? <TemplateUi api={api} /> : null}

          <div>
            <label htmlFor={EVENT_TITLE_ID} className="sr-only">
              Título
            </label>
            <FieldInput
              ref={titleRef}
              id={EVENT_TITLE_ID}
              placeholder="Adicionar título"
              maxLength={200}
              invalid={Boolean(error)}
              describedBy={`${EVENT_TITLE_ID}-error`}
              text={state.text.title}
              ranges={titleRanges}
              onEdit={onEdit("title")}
              onEdge={fromTitle}
              onKeyDown={
                onTitleKeyDown
                  ? (event) => onTitleKeyDown(event, api)
                  : undefined
              }
            />
            <p
              id={`${EVENT_TITLE_ID}-error`}
              role="alert"
              className="text-xs text-destructive empty:hidden"
            >
              {error ? (
                <span className="inline-block animate-message-in">{error}</span>
              ) : null}
            </p>
            {TitleAddon ? <TitleAddon api={api} /> : null}
          </div>
        </div>
      </header>

      <div
        data-event-scroll
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-4 py-3 sm:px-6"
      >
        <FormRow icon={<IconClock aria-hidden className="size-5" />}>
          <div className="flex h-11 items-center gap-2 rounded-lg border px-3 text-sm">
            <span>{dayLabel(slot.day)}</span>
            <span className="font-mono text-[13px] tabular-nums">
              {formatTimeRange(start, end)}
            </span>
            <span className="ml-auto text-xs text-muted-foreground">
              {formatDuration(SLOT_MINUTES)}
            </span>
          </div>
        </FormRow>

        <div>
          <CalendarPicker
            id={`${fieldId}-calendar`}
            calendars={writable}
            value={calendarId}
            onChange={(next) => {
              setCalendarId(next)
              setNotice(null)
            }}
          />
          {notice ? (
            <p
              aria-live="polite"
              className="mt-1 animate-quiet-fade pl-8 text-xs text-muted-foreground"
            >
              {notice}
            </p>
          ) : null}
        </div>

        <FormRow icon={<IconAlignLeft aria-hidden className="size-5" />}>
          <FieldTextarea
            ref={descriptionRef}
            label="Descrição"
            placeholder="Adicionar descrição"
            maxLength={2000}
            text={state.text.description}
            ranges={descriptionRanges}
            dim={dropped}
            onEdit={onEdit("description")}
            onEdge={fromDescription}
            onListKey={onListKey}
          />
        </FormRow>

        {dropped.size > 0 ? (
          <p className="-mt-2 pl-8 text-xs text-muted-foreground">
            Linhas com campos vazios ficam fora do evento.
          </p>
        ) : null}
      </div>

      <footer className="flex shrink-0 items-center gap-2 border-t bg-card px-4 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] sm:px-6 sm:pb-3">
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-11 rounded-lg px-4"
          onClick={onClose}
        >
          Cancelar
        </Button>
        <SubmitButton
          aria-keyshortcuts={SUBMIT_SHORTCUT}
          pending={false}
          className="flex-1 sm:ml-auto sm:w-auto sm:flex-none sm:px-4"
        >
          Criar evento
          <KbdHint />
        </SubmitButton>
      </footer>
    </form>
  )
}

/**
 * The mock "Novo evento" sheet: the real frame (floating sheet on a desk,
 * bottom drawer on a phone), header wash, calendar picker and footer, around
 * a title, a read-only "Quando" and a description that understand spots.
 * Variants plug their template UI in through `templateUi`.
 */
export function EventSheet({ slot, onClose, ...rest }: EventSheetProps) {
  // Keep the last slot while the sheet animates out.
  const [shown, setShown] = useState(slot)
  if (slot && slot !== shown) setShown(slot)

  return (
    <EventSheetFrame
      open={slot !== null}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      onOpenChangeComplete={() => {}}
      initialFocus={() => document.getElementById(EVENT_TITLE_ID) ?? true}
    >
      {shown ? (
        <Form key={shown.id} slot={shown} onClose={onClose} {...rest} />
      ) : null}
    </EventSheetFrame>
  )
}
