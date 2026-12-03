import { useMutation, useQueryClient } from "@tanstack/react-query"
import type { CalendarColor, CalendarVisibility } from "api/calendar-shared"

import { api, unwrap } from "@/lib/api"
import {
  parseEvent,
  serializeEventInput,
  type Calendar,
  type CalendarEvent,
  type EventInput,
} from "@/lib/calendar/types"
import { queryKeys } from "@/lib/query-keys"
import { useActiveSpaceId } from "@/lib/spaces/use-active-space-id"

export function useCreateCalendar() {
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()

  return useMutation({
    mutationFn: async (input: {
      name: string
      color: CalendarColor
      visibility: CalendarVisibility
    }) =>
      (await unwrap(api.api.spaces.calendars.$post({ json: input }))).calendar,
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
          api.api.spaces.calendars[":id"].$patch({ param: { id }, json })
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
        api.api.spaces.calendars[":id"].$delete({ param: { id: input.id } })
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

/** Optimistic: the checkbox and the grid react before the server answers. */
export function useSetCalendarHidden() {
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()
  const key = queryKeys.calendars(spaceId)

  return useMutation({
    mutationFn: (input: { id: string; hidden: boolean }) =>
      unwrap(
        api.api.spaces.calendars[":id"].hidden.$put({
          param: { id: input.id },
          json: { hidden: input.hidden },
        })
      ),
    onMutate: async ({ id, hidden }) => {
      await queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueryData<Calendar[]>(key)
      queryClient.setQueryData<Calendar[]>(key, (calendars) =>
        calendars?.map((calendar) =>
          calendar.id === id ? { ...calendar, hidden } : calendar
        )
      )
      return { previous }
    },
    onError: (_error, _input, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous)
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  })
}

type EventsSnapshot = [readonly unknown[], CalendarEvent[] | undefined][]

/** Shared by the event mutations: optimistic edit of every cached window. */
function useEventsCache() {
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()
  const prefix = queryKeys.events(spaceId)

  return {
    async apply(edit: (events: CalendarEvent[]) => CalendarEvent[]) {
      await queryClient.cancelQueries({ queryKey: prefix })
      const previous: EventsSnapshot = queryClient.getQueriesData<
        CalendarEvent[]
      >({ queryKey: prefix })
      queryClient.setQueriesData<CalendarEvent[]>(
        { queryKey: prefix },
        (events) => (events ? edit(events) : events)
      )
      return { previous }
    },
    restore(previous: EventsSnapshot | undefined) {
      for (const [key, data] of previous ?? []) {
        queryClient.setQueryData(key, data)
      }
    },
    settle: () => queryClient.invalidateQueries({ queryKey: prefix }),
  }
}

export function useCreateEvent() {
  const cache = useEventsCache()

  return useMutation({
    mutationFn: async (input: EventInput) =>
      parseEvent(
        (
          await unwrap(
            api.api.spaces.events.$post({ json: serializeEventInput(input) })
          )
        ).event
      ),
    onSettled: () => cache.settle(),
  })
}

export function useUpdateEvent() {
  const cache = useEventsCache()

  return useMutation({
    mutationFn: async (input: EventInput & { id: string }) => {
      const { id, ...rest } = input
      return parseEvent(
        (
          await unwrap(
            api.api.spaces.events[":id"].$put({
              param: { id },
              json: serializeEventInput(rest),
            })
          )
        ).event
      )
    },
    onMutate: ({ id, description, ...fields }) =>
      cache.apply((events) =>
        events.map((event) =>
          event.id === id
            ? { ...event, ...fields, description: description.trim() || null }
            : event
        )
      ),
    onError: (_error, _input, context) => cache.restore(context?.previous),
    onSettled: () => cache.settle(),
  })
}

export function useDeleteEvent() {
  const cache = useEventsCache()

  return useMutation({
    mutationFn: (input: { id: string }) =>
      unwrap(api.api.spaces.events[":id"].$delete({ param: { id: input.id } })),
    onMutate: ({ id }) =>
      cache.apply((events) => events.filter((event) => event.id !== id)),
    onError: (_error, _input, context) => cache.restore(context?.previous),
    onSettled: () => cache.settle(),
  })
}
