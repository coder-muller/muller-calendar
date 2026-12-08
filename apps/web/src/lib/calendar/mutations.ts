import {
  useMutation,
  useQueryClient,
  type QueryKey,
} from "@tanstack/react-query"
import { sameRule } from "api/calendar-rule"
import type { CalendarColor, CalendarVisibility } from "api/calendar-shared"
import { useCallback } from "react"

import { api, apiErrorMessage, unwrap } from "@/lib/api"
import { findCachedEvent } from "@/lib/calendar/cached-event"
import { addDays, MS_PER_DAY } from "@/lib/calendar/dates"
import {
  planEdit,
  reinsertRemoved,
  rememberPreview,
  restoreChanged,
  restoreFromPreview,
  type EventUndo,
  type RestoreFor,
  type Transform,
} from "@/lib/calendar/event-undo"
import { spaceRequest } from "@/lib/calendar/queries"
import {
  parseEvent,
  serializeEventInput,
  type Calendar,
  type CalendarEvent,
  type EventInput,
  type SeriesScope,
} from "@/lib/calendar/types"
import { queryKeys } from "@/lib/query-keys"
import { useActiveSpaceId } from "@/lib/spaces/use-active-space-id"
import type { Template } from "@/lib/templates/types"
import { toast } from "@/lib/toast"

export function useCreateCalendar() {
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()

  return useMutation({
    mutationFn: async (input: {
      name: string
      color: CalendarColor
      visibility: CalendarVisibility
    }) =>
      (
        await unwrap(
          api.api.spaces.calendars.$post({ json: input }, spaceRequest(spaceId))
        )
      ).calendar,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.calendars(spaceId) }),
  })
}

export function useUpdateCalendar() {
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()

  return useMutation({
    mutationFn: async (input: {
      id: string
      name?: string
      color?: CalendarColor
    }) => {
      const { id, ...json } = input
      return (
        await unwrap(
          api.api.spaces.calendars[":id"].$patch(
            { param: { id }, json },
            spaceRequest(spaceId)
          )
        )
      ).calendar
    },
    // A calendar's name is searchable.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.calendars(spaceId),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.eventSearches(spaceId),
        }),
      ]),
  })
}

/** Fails with `CALENDAR_LAST_SHARED`; its events go with it. */
export function useDeleteCalendar() {
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()

  return useMutation({
    mutationFn: (input: { id: string }) =>
      unwrap(
        api.api.spaces.calendars[":id"].$delete(
          { param: { id: input.id } },
          spaceRequest(spaceId)
        )
      ),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.calendars(spaceId),
        }),
        queryClient.invalidateQueries({ queryKey: queryKeys.events(spaceId) }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.exportEventsAll(spaceId),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.eventSearches(spaceId),
        }),
      ]),
  })
}

/**
 * Optimistic: the checkbox and the grid react before the server answers.
 * Rollback touches only that calendar, so a later toggle of another one
 * (or of the same one) is never erased by an earlier failure.
 */
export function useSetCalendarHidden() {
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()
  const key = queryKeys.calendars(spaceId)

  function setHidden(id: string, hidden: boolean) {
    queryClient.setQueryData<Calendar[]>(key, (calendars) =>
      calendars?.map((calendar) =>
        calendar.id === id ? { ...calendar, hidden } : calendar
      )
    )
  }

  return useMutation({
    // Same scope as useShowOnlyCalendar: their requests run one at a time, in order.
    scope: { id: `calendar-visibility:${spaceId}` },
    mutationFn: (input: { id: string; hidden: boolean }) =>
      unwrap(
        api.api.spaces.calendars[":id"].hidden.$put(
          { param: { id: input.id }, json: { hidden: input.hidden } },
          spaceRequest(spaceId)
        )
      ),
    onMutate: async ({ id, hidden }) => {
      await queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient
        .getQueryData<Calendar[]>(key)
        ?.find((calendar) => calendar.id === id)?.hidden
      setHidden(id, hidden)
      return { previous }
    },
    onError: (error, { id }, context) => {
      if (context?.previous !== undefined) setHidden(id, context.previous)
      toast.error(
        apiErrorMessage(
          error,
          "Não foi possível mostrar ou ocultar o calendário. Tente novamente."
        )
      )
    },
    // Hidden calendars are left out of a search by the server.
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: key }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.eventSearches(spaceId),
        }),
      ]),
  })
}

/**
 * Shows only one calendar (every other is hidden), or all of them with `null`.
 * Optimistic over the whole list; a failure restores the list as it was.
 */
export function useShowOnlyCalendar() {
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()
  const key = queryKeys.calendars(spaceId)

  return useMutation({
    // Same scope as useSetCalendarHidden: a double-click fires two toggles and
    // then this, and their requests must not race.
    scope: { id: `calendar-visibility:${spaceId}` },
    mutationFn: (input: { onlyId: string | null }) =>
      unwrap(
        api.api.spaces.calendars.visibility.$put(
          { json: { onlyId: input.onlyId } },
          spaceRequest(spaceId)
        )
      ),
    onMutate: async ({ onlyId }) => {
      await queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueryData<Calendar[]>(key)
      queryClient.setQueryData<Calendar[]>(key, (calendars) =>
        calendars?.map((calendar) => ({
          ...calendar,
          hidden: onlyId !== null && calendar.id !== onlyId,
        }))
      )
      return { previous }
    },
    onError: (error, _input, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous)
      toast.error(
        apiErrorMessage(
          error,
          "Não foi possível mudar os calendários visíveis. Tente novamente."
        )
      )
    },
    // Hidden calendars are left out of a search by the server.
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: key }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.eventSearches(spaceId),
        }),
      ]),
  })
}

/** Shared by the event mutations: optimistic edit of every cached window. */
function useEventsCache() {
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()
  const prefix = queryKeys.events(spaceId)

  function windows() {
    return queryClient.getQueriesData<CalendarEvent[]>({ queryKey: prefix })
  }

  return {
    cancel: () => queryClient.cancelQueries({ queryKey: prefix }),
    /** The newest cached copy, not the first window that happens to hold it. */
    find: (id: string) => findCachedEvent(queryClient, spaceId, id),
    /**
     * Runs `transform` over every cached event. When the cache already holds
     * a preview of an event, `restoreFor` gives, per window, what that event
     * goes back to on rollback instead of the preview.
     */
    apply(transform: Transform, restoreFor?: RestoreFor): EventUndo {
      const { writes, undo } = planEdit(windows(), transform, restoreFor)
      for (const { key, events } of writes) {
        queryClient.setQueryData<CalendarEvent[]>(key, events)
      }
      return undo
    },
    /** Puts back only what the failed edit changed, in the windows that had it. */
    rollback(undo: EventUndo | undefined) {
      if (!undo) return
      for (const { key, previous } of undo.changed) {
        queryClient.setQueryData<CalendarEvent[]>(key, (events) =>
          restoreChanged(events, previous)
        )
      }
      // Ascending index per window, so each splice lands where it was.
      for (const { key, index, event } of undo.removed) {
        queryClient.setQueryData<CalendarEvent[]>(key, (events) =>
          reinsertRemoved(events, index, event)
        )
      }
    },
    /**
     * Every write is also a line in some event's history, so the histories go
     * stale with the windows. They are not awaited: the mutation ends with the
     * grid, and a history that is on screen refetches by itself.
     */
    settle: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.eventActivities(spaceId),
      })
      void queryClient.invalidateQueries({
        queryKey: queryKeys.exportEventsAll(spaceId),
      })
      void queryClient.invalidateQueries({
        queryKey: queryKeys.eventSearches(spaceId),
      })
      return queryClient.invalidateQueries({ queryKey: prefix })
    },
  }
}

/**
 * Moves one cached occurrence at once (to hold a dropped position while the
 * scope is being asked). `restore` puts it back exactly as it was.
 */
export function usePreviewEvent() {
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()

  return useCallback(
    (id: string, change: { start: Date; end: Date }) => {
      const prefix = queryKeys.events(spaceId)
      // A refetch in flight would draw the old position over the preview.
      void queryClient.cancelQueries({ queryKey: prefix })

      // The newest copy, taken before the preview overwrites every window.
      const original = findCachedEvent(queryClient, spaceId, id)
      const held: { key: QueryKey; previous: CalendarEvent }[] = []
      for (const [key, events] of queryClient.getQueriesData<CalendarEvent[]>({
        queryKey: prefix,
      })) {
        const previous = events?.find((event) => event.id === id)
        if (!previous) continue
        held.push({ key, previous })
        queryClient.setQueryData<CalendarEvent[]>(key, (current) =>
          current?.map((event) =>
            event.id === id ? { ...event, ...change } : event
          )
        )
      }

      if (original) rememberPreview(original, held)

      return {
        original,
        restore() {
          for (const { key, previous } of held) {
            queryClient.setQueryData<CalendarEvent[]>(key, (current) =>
              current?.map((event) => (event.id === id ? previous : event))
            )
          }
        },
      }
    },
    [queryClient, spaceId]
  )
}

export function useCreateEvent() {
  const cache = useEventsCache()
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()

  return useMutation({
    mutationFn: async (input: EventInput) =>
      parseEvent(
        (
          await unwrap(
            api.api.spaces.events.$post(
              {
                json: {
                  ...serializeEventInput(input),
                  ...(input.templateId ? { templateId: input.templateId } : {}),
                },
              },
              spaceRequest(spaceId)
            )
          )
        ).event
      ),
    onSuccess: (_event, input) => {
      // A use only reorders the templates (most used first): count it here
      // instead of refetching the list.
      const { templateId } = input
      if (!templateId) return
      queryClient.setQueryData<Template[]>(
        queryKeys.templates(spaceId),
        (templates) =>
          templates?.map((template) =>
            template.id === templateId
              ? {
                  ...template,
                  useCount: template.useCount + 1,
                  lastUsedAt: new Date().toISOString(),
                }
              : template
          )
      )
    },
    onSettled: () => cache.settle(),
  })
}

/** Whether an edit changed nothing but when the event happens. */
function onlyTimesChanged(before: CalendarEvent, input: EventInput): boolean {
  return (
    before.calendarId === input.calendarId &&
    before.title === input.title &&
    before.description === (input.description.trim() || null) &&
    before.allDay === input.allDay &&
    before.links.length === input.links.length &&
    before.links.every((link, index) => link === input.links[index]) &&
    sameRule(before.series?.rule ?? null, input.recurrence)
  )
}

/**
 * How far an edit moves a series: every occurrence it reaches shifts by the
 * same delta and takes the new duration. All-day events move by whole local
 * days, so a DST change never leaves them off midnight.
 */
function shifter(before: CalendarEvent, input: EventInput) {
  if (input.allDay) {
    const days = Math.round(
      (input.start.getTime() - before.start.getTime()) / MS_PER_DAY
    )
    const length = Math.round(
      (input.end.getTime() - input.start.getTime()) / MS_PER_DAY
    )
    return (event: CalendarEvent): CalendarEvent => {
      const start = addDays(event.start, days)
      return { ...event, start, end: addDays(start, length) }
    }
  }
  const delta = input.start.getTime() - before.start.getTime()
  const length = input.end.getTime() - input.start.getTime()
  return (event: CalendarEvent): CalendarEvent => {
    const start = new Date(event.start.getTime() + delta)
    return { ...event, start, end: new Date(start.getTime() + length) }
  }
}

/** Whether `event` is an occurrence the scope reaches besides the edited one. */
function inScope(
  event: CalendarEvent,
  eventId: string,
  scope: SeriesScope | undefined,
  occurrence: Date | undefined
): boolean {
  if (event.series?.id !== eventId) return false
  if (scope === "all") return true
  return (
    scope === "following" &&
    occurrence !== undefined &&
    event.series.occurrence.getTime() >= occurrence.getTime()
  )
}

/**
 * `id` is the occurrence's key (what the cache is searched by), `eventId` what
 * the API addresses. For a series, `scope` and `occurrence` are required.
 * `rollbackTo` is the event to restore on failure when the caller already
 * moved it with `usePreviewEvent`.
 */
export type UpdateEventVariables = EventInput & {
  id: string
  eventId: string
  scope?: SeriesScope
  occurrence?: Date
  rollbackTo?: CalendarEvent
}

function splitUpdate(variables: UpdateEventVariables) {
  const { id, eventId, scope, occurrence, rollbackTo, ...input } = variables
  return { id, eventId, scope, occurrence, rollbackTo, input }
}

export function useUpdateEvent() {
  const cache = useEventsCache()
  const spaceId = useActiveSpaceId()

  return useMutation({
    mutationFn: async (variables: UpdateEventVariables) => {
      const { eventId, scope, occurrence, input } = splitUpdate(variables)
      return parseEvent(
        (
          await unwrap(
            api.api.spaces.events[":id"].$put(
              {
                param: { id: eventId },
                json: {
                  ...serializeEventInput(input),
                  scope,
                  occurrence: occurrence?.toISOString(),
                },
              },
              spaceRequest(spaceId)
            )
          )
        ).event
      )
    },
    onMutate: async (variables) => {
      const { id, eventId, scope, occurrence, rollbackTo, input } =
        splitUpdate(variables)
      await cache.cancel()
      const before = rollbackTo ?? cache.find(id)
      const fields = {
        calendarId: input.calendarId,
        title: input.title,
        description: input.description.trim() || null,
        allDay: input.allDay,
        links: input.links,
        start: input.start,
        end: input.end,
      }
      // Siblings move only when nothing but the time changed: any other
      // edit reaches them through the refetch on settle.
      const shift =
        before && scope && scope !== "this" && onlyTimesChanged(before, input)
          ? shifter(before, input)
          : null

      return cache.apply((event) => {
        if (event.id === id) return { ...event, ...fields }
        if (shift && inScope(event, eventId, scope, occurrence)) {
          return shift(event)
        }
        return undefined
      }, restoreFromPreview(rollbackTo))
    },
    onError: (_error, _input, undo) => cache.rollback(undo),
    onSettled: () => cache.settle(),
  })
}

export function useDeleteEvent() {
  const cache = useEventsCache()
  const spaceId = useActiveSpaceId()

  return useMutation({
    mutationFn: (input: {
      id: string
      eventId: string
      scope?: SeriesScope
      occurrence?: Date
    }) =>
      unwrap(
        api.api.spaces.events[":id"].$delete(
          {
            param: { id: input.eventId },
            query: {
              scope: input.scope,
              occurrence: input.occurrence?.toISOString(),
            },
          },
          spaceRequest(spaceId)
        )
      ),
    onMutate: async ({ id, eventId, scope, occurrence }) => {
      await cache.cancel()
      return cache.apply((event) => {
        if (event.id === id) return null
        return inScope(event, eventId, scope, occurrence) ? null : undefined
      })
    },
    onError: (_error, _input, undo) => cache.rollback(undo),
    onSettled: () => cache.settle(),
  })
}

/**
 * Puts a deleted single event back with the SAME id, author and history (the
 * undo of its deletion). The window and the history refresh on settle.
 */
export function useRestoreEvent() {
  const cache = useEventsCache()
  const spaceId = useActiveSpaceId()

  return useMutation({
    mutationFn: async (input: { eventId: string }) =>
      parseEvent(
        (
          await unwrap(
            api.api.spaces.events[":id"].restore.$post(
              { param: { id: input.eventId } },
              spaceRequest(spaceId)
            )
          )
        ).event
      ),
    onSettled: () => cache.settle(),
  })
}
