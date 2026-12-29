import { useCallback, useEffect, useMemo, useRef } from "react"

import { writableCalendars } from "@/components/calendar/event-sheet/calendar-memory"
import { useAskScope } from "@/components/calendar/event-sheet/scope-dialog"
import { apiErrorMessage } from "@/lib/api"
import {
  useCreateEvent,
  useDeleteEvent,
  useUpdateEvent,
} from "@/lib/calendar/mutations"
import { useCalendars } from "@/lib/calendar/queries"
import {
  toEventInput,
  type Calendar,
  type CalendarEvent,
  type SeriesScope,
} from "@/lib/calendar/types"
import { toast } from "@/lib/toast"

/**
 * The API refuses a calendar change for a single date of a series, so only the
 * series from here on or as a whole can move. The first occurrence's
 * "following" is its "all".
 */
function moveScopes(event: CalendarEvent): SeriesScope[] {
  return event.series?.isFirst ? ["all"] : ["following", "all"]
}

/**
 * A copy stays in the event's own calendar, so it never reaches people who
 * could not see the original: only offered where this person can write.
 */
export function canDuplicateIn(
  event: CalendarEvent,
  writable: readonly Calendar[]
): boolean {
  return writable.some((calendar) => calendar.id === event.calendarId)
}

/**
 * Where the event can move to; empty hides "Mover para". An occurrence
 * edited on its own is left out: the series edit would take its own times
 * and text along and shift the whole series to them.
 */
export function moveTargets(
  event: CalendarEvent,
  writable: Calendar[]
): Calendar[] {
  if (!event.canEdit || event.series?.isOverride || writable.length < 2) {
    return []
  }
  return writable
}

/**
 * Event actions shared by the context menu and the peek card. Every function
 * is stable (nothing here changes identity between renders) and never rejects:
 * a failure is toasted.
 */
export function useEventActions() {
  const { mutateAsync: createEvent } = useCreateEvent()
  const { mutateAsync: updateEvent } = useUpdateEvent()
  const { mutateAsync: deleteEvent } = useDeleteEvent()
  const ask = useAskScope()
  const calendars = useCalendars()

  // Read at call time, so the functions below never change identity.
  const calendarsRef = useRef(calendars.data)
  useEffect(() => {
    calendarsRef.current = calendars.data
  }, [calendars.data])

  /**
   * A standalone copy of this occurrence (no recurrence), in the same
   * calendar. Resolves with the copy, or null when nothing was created.
   */
  const duplicate = useCallback(
    async (event: CalendarEvent): Promise<CalendarEvent | null> => {
      const writable = writableCalendars(calendarsRef.current ?? [])
      if (!canDuplicateIn(event, writable)) return null
      const calendarId = event.calendarId

      let copy: CalendarEvent
      try {
        copy = await createEvent({
          ...toEventInput(event),
          calendarId,
          recurrence: null,
        })
      } catch (error) {
        toast.error(
          apiErrorMessage(
            error,
            "Não foi possível duplicar o evento. Tente de novo."
          )
        )
        return null
      }

      let undone = false
      const toastId = toast.success("Evento duplicado", {
        action: {
          label: "Desfazer",
          onClick: () => {
            // One undo per copy: dismiss first, ignore a second click.
            if (undone) return
            undone = true
            toast.dismiss(toastId)
            deleteEvent({ id: copy.id, eventId: copy.eventId }).catch(
              (error: unknown) => {
                toast.error(
                  apiErrorMessage(
                    error,
                    "Não foi possível desfazer. Exclua a cópia pelo calendário."
                  )
                )
              }
            )
          },
        },
      })
      return copy
    },
    [createEvent, deleteEvent]
  )

  /**
   * Puts the event in another calendar. A series asks how far the move
   * reaches (this date is never offered: the API only moves a series).
   * Resolves true once it moved.
   */
  const moveTo = useCallback(
    async (event: CalendarEvent, calendarId: string): Promise<boolean> => {
      if (calendarId === event.calendarId) return false

      const series = event.series
      let scope: SeriesScope | undefined
      if (series) {
        const picked = await ask({
          action: "calendar",
          allowed: moveScopes(event),
        })
        if (!picked) return false
        scope = picked
      }

      try {
        await updateEvent({
          ...toEventInput(event),
          calendarId,
          id: event.id,
          eventId: event.eventId,
          scope,
          occurrence: series?.occurrence,
        })
      } catch (error) {
        toast.error(
          apiErrorMessage(
            error,
            "Não foi possível mover o evento. Tente de novo."
          )
        )
        return false
      }

      const target = calendarsRef.current?.find(
        (calendar) => calendar.id === calendarId
      )
      toast.success(target ? `Movido para ${target.name}` : "Evento movido")
      return true
    },
    [ask, updateEvent]
  )

  /** Copies the link; "Link copiado" only once the browser said so. */
  const copyMeetingLink = useCallback(async (url: string): Promise<boolean> => {
    try {
      if (!navigator.clipboard) throw new Error("no clipboard")
      await navigator.clipboard.writeText(url)
    } catch {
      toast.error("Não foi possível copiar o link.")
      return false
    }
    toast.success("Link copiado")
    return true
  }, [])

  return useMemo(
    () => ({ duplicate, moveTo, copyMeetingLink }),
    [duplicate, moveTo, copyMeetingLink]
  )
}
