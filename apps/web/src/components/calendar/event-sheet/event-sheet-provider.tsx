import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react"
import type { CalendarColor } from "api/calendar-shared"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@workspace/ui/components/alert-dialog"
import { Spinner } from "@workspace/ui/components/spinner"

import {
  defaultCalendarId,
  writableCalendars,
} from "@/components/calendar/event-sheet/calendar-memory"
import { EventDetails } from "@/components/calendar/event-sheet/event-details"
import type { EventDraft } from "@/components/calendar/event-sheet/event-draft"
import {
  EVENT_TITLE_ID,
  EventForm,
  type FormInitial,
} from "@/components/calendar/event-sheet/event-form"
import { EventSheetFrame } from "@/components/calendar/event-sheet/event-sheet-frame"
import {
  HISTORY_TITLE_ID,
  HistoryCard,
} from "@/components/calendar/event-sheet/history-card"
import {
  HistoryContext,
  useHistoryDeck,
} from "@/components/calendar/event-sheet/use-history-deck"
import { addDays, addMinutes, startOfDay } from "@/lib/calendar/dates"
import { NO_WRITABLE_CALENDAR } from "@/components/calendar/event-sheet/use-can-create-event"
import { useCalendars } from "@/lib/calendar/queries"
import type { DeleteUndo } from "@/components/calendar/event-sheet/use-delete-flow"
import { useRestoreEvent, useUpdateEvent } from "@/lib/calendar/mutations"
import type { VisibleEvent } from "@/lib/calendar/types"
import { apiErrorMessage, isApiError } from "@/lib/api"
import { toast } from "@/lib/toast"

export type { EventDraft }

type Actions = {
  openCreate: (draft?: Partial<EventDraft>) => void
  openEvent: (event: VisibleEvent) => void
}

type Live = {
  draft: EventDraft | null
  activeEventId: string | null
}

type Content =
  | { mode: "create"; key: number; swap: boolean; initial: FormInitial }
  | {
      mode: "edit"
      key: number
      swap: boolean
      event: VisibleEvent
      initial: FormInitial
    }
  | { mode: "read"; key: number; swap: boolean; event: VisibleEvent }

/**
 * Two contexts on purpose: the actions never change, so the page that only
 * opens the sheet never re-renders because of it; the live part changes with
 * the dates, times and calendar of the form (never with the title).
 */
const ActionsContext = createContext<Actions | null>(null)
const LiveContext = createContext<Live | null>(null)
const ColorContext = createContext<CalendarColor | null>(null)

const HALF_HOUR_MS = 30 * 60_000

/** The next half hour from now: 14:10 → 14:30, 14:30 → 15:00. */
function nextHalfHour(now = new Date()): Date {
  return new Date(Math.floor(now.getTime() / HALF_HOUR_MS + 1) * HALF_HOUR_MS)
}

/** `openCreate(partial)` merged over the defaults, always a valid range. */
function resolveDraft(partial: Partial<EventDraft> = {}): EventDraft {
  const allDay = partial.allDay ?? false
  const start = allDay
    ? startOfDay(partial.start ?? new Date())
    : (partial.start ?? nextHalfHour())
  const fallbackEnd = allDay ? addDays(start, 1) : addMinutes(start, 60)
  const end =
    partial.end && partial.end.getTime() > start.getTime()
      ? partial.end
      : fallbackEnd
  return { start, end, allDay, calendarId: partial.calendarId }
}

function sameDraft(a: EventDraft | null, b: EventDraft | null) {
  if (a === b) return true
  if (!a || !b) return false
  return (
    a.allDay === b.allDay &&
    a.calendarId === b.calendarId &&
    a.start.getTime() === b.start.getTime() &&
    a.end.getTime() === b.end.getTime()
  )
}

export function EventSheetProvider({ children }: { children: ReactNode }) {
  const calendars = useCalendars()
  const { mutateAsync: restoreEvent } = useRestoreEvent()
  const { mutateAsync: updateEvent } = useUpdateEvent()

  const [open, setOpen] = useState(false)
  const [content, setContent] = useState<Content | null>(null)
  const [live, setLive] = useState<Live>({ draft: null, activeEventId: null })
  const [discardOpen, setDiscardOpen] = useState(false)
  // The history card dealt over the event: closed whenever the sheet closes
  // or shows another event.
  const history = useHistoryDeck()
  const historyActions = useMemo(() => ({ show: history.show }), [history.show])
  const keepEditingRef = useRef<HTMLButtonElement>(null)

  // Read inside the stable actions, so they never change identity.
  const calendarsRef = useRef(calendars.data)
  useEffect(() => {
    calendarsRef.current = calendars.data
  }, [calendars.data])
  const keyRef = useRef(0)
  // Whether the form has unsaved edits: a ref, because it changes on every
  // keystroke and nothing on screen depends on it.
  const dirtyRef = useRef(false)

  const resetHistory = history.reset

  const openCreate = useCallback(
    (partial?: Partial<EventDraft>) => {
      const draft = resolveDraft(partial)
      const list = calendarsRef.current ?? []
      // Safety net for any entry point: nowhere to put an event, nothing opens.
      if (calendarsRef.current && writableCalendars(list).length === 0) return
      const calendarId = defaultCalendarId(list, draft.calendarId)
      dirtyRef.current = false
      resetHistory()
      keyRef.current += 1
      const key = keyRef.current
      setContent((previous) => ({
        mode: "create",
        key,
        swap: previous !== null,
        initial: {
          title: "",
          description: "",
          calendarId,
          schedule: draft,
          links: [],
          recurrence: null,
        },
      }))
      // The ghost shows up with the sheet, before the form has mounted.
      setLive({ draft: { ...draft, calendarId }, activeEventId: null })
      setOpen(true)
    },
    [resetHistory]
  )

  const openEvent = useCallback(
    (event: VisibleEvent) => {
      dirtyRef.current = false
      resetHistory()
      keyRef.current += 1
      const key = keyRef.current
      setContent((previous) => {
        const swap = previous !== null
        return event.canEdit
          ? {
              mode: "edit",
              key,
              swap,
              event,
              initial: {
                title: event.title,
                description: event.description ?? "",
                calendarId: event.calendarId,
                schedule: {
                  start: event.start,
                  end: event.end,
                  allDay: event.allDay,
                },
                links: event.links,
                recurrence: event.series?.rule ?? null,
              },
            }
          : { mode: "read", key, swap, event }
      })
      setLive({ draft: null, activeEventId: event.id })
      setOpen(true)
    },
    [resetHistory]
  )

  const actions = useMemo<Actions>(
    () => ({ openCreate, openEvent }),
    [openCreate, openEvent]
  )

  const setDraft = useCallback((draft: EventDraft) => {
    setLive((current) =>
      sameDraft(current.draft, draft) ? current : { ...current, draft }
    )
  }, [])

  const setDirty = useCallback((dirty: boolean) => {
    dirtyRef.current = dirty
  }, [])

  /** Closes for good reasons (saved, deleted, discarded): no questions. */
  const close = useCallback(() => {
    setDiscardOpen(false)
    setOpen(false)
  }, [])

  /** Closes if nothing is lost, else asks. */
  const requestClose = useCallback(() => {
    if (dirtyRef.current) setDiscardOpen(true)
    else close()
  }, [close])

  /** After the exit animation: only now is the content let go. */
  const afterToggle = useCallback(
    (next: boolean) => {
      if (next) return
      setContent(null)
      setLive({ draft: null, activeEventId: null })
      dirtyRef.current = false
      resetHistory()
    },
    [resetHistory]
  )

  // "Desfazer" on the deletion toast: a single event is restored by id (same
  // id, author and history), an occurrence is put back (an edit of just that
  // date, which also clears its exception).
  const restoring = useRef(new WeakSet<DeleteUndo>())
  const restore = useCallback(
    async (undo: DeleteUndo) => {
      // Each deletion owns one undo object: a second "Desfazer" for it
      // while the first is still running is ignored.
      if (restoring.current.has(undo)) return
      restoring.current.add(undo)
      try {
        if (undo.kind === "restore") {
          await restoreEvent({ eventId: undo.eventId })
        } else {
          await updateEvent({
            ...undo.input,
            id: undo.id,
            eventId: undo.eventId,
            scope: "this",
            occurrence: undo.occurrence,
          })
        }
        toast.success("Evento restaurado")
      } catch (error) {
        // Someone else put it back first: it is there, which is what was asked.
        if (isApiError(error) && error.code === "ALREADY_RESTORED") {
          toast.success(apiErrorMessage(error, "Evento restaurado"))
          return
        }
        restoring.current.delete(undo)
        toast.error(
          apiErrorMessage(error, "Não foi possível restaurar o evento.")
        )
      }
    },
    [restoreEvent, updateEvent]
  )

  const writable = useMemo(
    () => (calendars.data ? writableCalendars(calendars.data) : undefined),
    [calendars.data]
  )

  // Only an existing event has a history to deal.
  const historyEvent =
    content && content.mode !== "create" ? content.event : null

  const draftColor = useMemo<CalendarColor | null>(() => {
    const id = live.draft?.calendarId
    if (!id) return null
    return calendars.data?.find((calendar) => calendar.id === id)?.color ?? null
  }, [live.draft?.calendarId, calendars.data])

  return (
    <ActionsContext.Provider value={actions}>
      <LiveContext.Provider value={live}>
        <ColorContext.Provider value={draftColor}>
          {children}
        </ColorContext.Provider>
      </LiveContext.Provider>

      <HistoryContext.Provider value={historyActions}>
        <EventSheetFrame
          open={open}
          onOpenChange={(next) => {
            if (!next) requestClose()
          }}
          onOpenChangeComplete={afterToggle}
          deck={
            content && historyEvent
              ? {
                  open: history.open,
                  scope: content.key,
                  labelledBy: HISTORY_TITLE_ID,
                  onBack: history.back,
                  card: (
                    <HistoryCard
                      event={historyEvent}
                      open={history.open}
                      onBack={history.back}
                    />
                  ),
                }
              : undefined
          }
          initialFocus={(openType) => {
            // A new event starts at the title. On a phone, an existing one
            // does not raise the keyboard until asked to.
            const wantsTitle =
              content?.mode === "create" ||
              (content?.mode === "edit" && openType !== "touch")
            return (
              (wantsTitle && document.getElementById(EVENT_TITLE_ID)) || true
            )
          }}
        >
          {content ? (
            <div
              key={content.key}
              className={
                content.swap
                  ? "flex min-h-0 flex-1 animate-quiet-fade flex-col"
                  : "flex min-h-0 flex-1 flex-col"
              }
            >
              {content.mode === "read" ? (
                <EventDetails
                  event={content.event}
                  onClose={close}
                  onRestore={restore}
                />
              ) : content.mode === "create" && writable?.length === 0 ? (
                // Opened while the calendars were still loading, and none takes
                // events: a form with nowhere to save would be a dead end.
                <p className="flex flex-1 items-center justify-center p-10 text-center text-sm text-pretty text-muted-foreground">
                  {NO_WRITABLE_CALENDAR}
                </p>
              ) : writable ? (
                <EventForm
                  mode={content.mode}
                  event={content.mode === "edit" ? content.event : undefined}
                  initial={content.initial}
                  calendars={writable}
                  onDraftChange={setDraft}
                  onDirtyChange={setDirty}
                  onClose={close}
                  onRequestClose={requestClose}
                  onRestore={restore}
                />
              ) : (
                <div className="flex flex-1 items-center justify-center p-10">
                  <Spinner aria-hidden />
                </div>
              )}
            </div>
          ) : null}
        </EventSheetFrame>
      </HistoryContext.Provider>

      <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <AlertDialogContent size="sm" initialFocus={keepEditingRef}>
          <AlertDialogHeader>
            <AlertDialogTitle>Descartar alterações?</AlertDialogTitle>
            <AlertDialogDescription>
              O que você mudou neste evento ainda não foi salvo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {/* Stacked, the main action first; focus starts on the safe one. */}
          <AlertDialogFooter className="group-data-[size=sm]/alert-dialog-content:grid-cols-1">
            <AlertDialogAction
              variant="destructive"
              size="lg"
              className="h-11 w-full rounded-lg px-4 sm:h-10"
              onClick={close}
            >
              Descartar
            </AlertDialogAction>
            <AlertDialogCancel
              ref={keepEditingRef}
              size="lg"
              className="h-11 w-full rounded-lg px-4 sm:h-10"
            >
              Continuar editando
            </AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ActionsContext.Provider>
  )
}

/**
 * Only the stable actions: a caller that just opens the sheet does not
 * re-render when the draft changes.
 */
export function useEventSheetActions(): Actions {
  const actions = useContext(ActionsContext)
  if (!actions) {
    throw new Error(
      "useEventSheetActions must be used inside <EventSheetProvider>"
    )
  }
  return actions
}

export function useEventSheet() {
  const actions = useContext(ActionsContext)
  const live = useContext(LiveContext)
  const draftColor = useContext(ColorContext)
  if (!actions || !live) {
    throw new Error("useEventSheet must be used inside <EventSheetProvider>")
  }

  return useMemo(
    () => ({
      openCreate: actions.openCreate,
      openEvent: actions.openEvent,
      draft: live.draft,
      draftColor,
      activeEventId: live.activeEventId,
    }),
    [actions, live, draftColor]
  )
}
