import { useMutation, useQueryClient } from "@tanstack/react-query"
import type { CalendarColor, CalendarVisibility } from "api/calendar-shared"

import { api, apiErrorMessage, unwrap } from "@/lib/api"
import { spaceRequest } from "@/lib/calendar/queries"
import {
  parseEvent,
  serializeEventInput,
  type Calendar,
  type CalendarEvent,
  type EventInput,
} from "@/lib/calendar/types"
import { queryKeys } from "@/lib/query-keys"
import { useActiveSpaceId } from "@/lib/spaces/use-active-space-id"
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
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.calendars(spaceId) }),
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
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  })
}

/** What an optimistic edit changed, to undo exactly that and nothing else. */
type EventUndo =
  | { kind: "update"; id: string; previous: CalendarEvent }
  | {
      kind: "delete"
      id: string
      /** Every cached window that held the event, and where. */
      slots: { key: readonly unknown[]; index: number; event: CalendarEvent }[]
    }
  | { kind: "none" }

/** Shared by the event mutations: optimistic edit of every cached window. */
function useEventsCache() {
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()
  const prefix = queryKeys.events(spaceId)

  function windows() {
    return queryClient.getQueriesData<CalendarEvent[]>({ queryKey: prefix })
  }

  return {
    async update(
      id: string,
      edit: (event: CalendarEvent) => CalendarEvent
    ): Promise<EventUndo> {
      await queryClient.cancelQueries({ queryKey: prefix })
      let previous: CalendarEvent | undefined
      for (const [, events] of windows()) {
        previous ??= events?.find((event) => event.id === id)
      }
      queryClient.setQueriesData<CalendarEvent[]>(
        { queryKey: prefix },
        (events) =>
          events?.map((event) => (event.id === id ? edit(event) : event))
      )
      return previous ? { kind: "update", id, previous } : { kind: "none" }
    },
    async remove(id: string): Promise<EventUndo> {
      await queryClient.cancelQueries({ queryKey: prefix })
      const slots: Extract<EventUndo, { kind: "delete" }>["slots"] = []
      for (const [key, events] of windows()) {
        const index = events?.findIndex((event) => event.id === id) ?? -1
        const event = events?.[index]
        if (event) slots.push({ key, index, event })
      }
      queryClient.setQueriesData<CalendarEvent[]>(
        { queryKey: prefix },
        (events) => events?.filter((event) => event.id !== id)
      )
      return { kind: "delete", id, slots }
    },
    /** Puts back only the event that failed, in the windows that had it. */
    rollback(undo: EventUndo | undefined) {
      if (!undo || undo.kind === "none") return
      if (undo.kind === "update") {
        queryClient.setQueriesData<CalendarEvent[]>(
          { queryKey: prefix },
          (events) =>
            events?.map((event) =>
              event.id === undo.id ? undo.previous : event
            )
        )
        return
      }
      for (const { key, index, event } of undo.slots) {
        queryClient.setQueryData<CalendarEvent[]>(key, (events) => {
          if (!events || events.some((other) => other.id === event.id)) {
            return events
          }
          const next = [...events]
          next.splice(Math.min(index, next.length), 0, event)
          return next
        })
      }
    },
    settle: () => queryClient.invalidateQueries({ queryKey: prefix }),
  }
}

export function useCreateEvent() {
  const cache = useEventsCache()
  const spaceId = useActiveSpaceId()

  return useMutation({
    mutationFn: async (input: EventInput) =>
      parseEvent(
        (
          await unwrap(
            api.api.spaces.events.$post(
              { json: serializeEventInput(input) },
              spaceRequest(spaceId)
            )
          )
        ).event
      ),
    onSettled: () => cache.settle(),
  })
}

export function useUpdateEvent() {
  const cache = useEventsCache()
  const spaceId = useActiveSpaceId()

  return useMutation({
    mutationFn: async (input: EventInput & { id: string }) => {
      const { id, ...rest } = input
      return parseEvent(
        (
          await unwrap(
            api.api.spaces.events[":id"].$put(
              { param: { id }, json: serializeEventInput(rest) },
              spaceRequest(spaceId)
            )
          )
        ).event
      )
    },
    onMutate: ({ id, description, ...fields }) =>
      cache.update(id, (event) => ({
        ...event,
        ...fields,
        description: description.trim() || null,
      })),
    onError: (_error, _input, undo) => cache.rollback(undo),
    onSettled: () => cache.settle(),
  })
}

export function useDeleteEvent() {
  const cache = useEventsCache()
  const spaceId = useActiveSpaceId()

  return useMutation({
    mutationFn: (input: { id: string }) =>
      unwrap(
        api.api.spaces.events[":id"].$delete(
          { param: { id: input.id } },
          spaceRequest(spaceId)
        )
      ),
    onMutate: ({ id }) => cache.remove(id),
    onError: (_error, _input, undo) => cache.rollback(undo),
    onSettled: () => cache.settle(),
  })
}
