import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query"
import {
  parseEvent,
  serializeEventInput,
  type CalendarEvent,
  type EventInput,
  type SeriesScope,
  type WireEvent,
} from "web/calendar/types"

import { useActiveSpaceId } from "@/features/spaces/api"
import { api, getBelievedSpaceId, SPACE_HEADER, unwrap } from "@/lib/api"
import { queryKeys } from "@/lib/query-keys"

export type { EventInput, SeriesScope }

function forSpace(spaceId: string | null) {
  if (spaceId === null || getBelievedSpaceId() !== spaceId) {
    throw new Error("SPACE_MISMATCH")
  }
  return { headers: { [SPACE_HEADER]: spaceId } }
}

/** An occurrence by id from any cached window (they hold the wire shape). */
function findCached(
  queryClient: QueryClient,
  spaceId: string | null,
  id: string
): WireEvent | undefined {
  for (const [, data] of queryClient.getQueriesData<WireEvent[]>({
    queryKey: queryKeys.events(spaceId),
  })) {
    const hit = Array.isArray(data) ? data.find((e) => e.id === id) : undefined
    if (hit) return hit
  }
  return undefined
}

/**
 * One occurrence for the detail sheet: instant from the calendar's cache,
 * then confirmed by the lookup route (an id the calendar no longer has, or
 * that I can no longer see, comes back absent → `null`).
 */
export function useEvent(id: string) {
  const spaceId = useActiveSpaceId()
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: [...queryKeys.events(spaceId), "lookup", id],
    queryFn: async (): Promise<WireEvent[]> =>
      (
        await unwrap(
          api.api.spaces.events.lookup.$get(
            { query: { ids: [id] } },
            forSpace(spaceId)
          )
        )
      ).events,
    initialData: () => {
      const hit = findCached(queryClient, spaceId, id)
      return hit ? [hit] : undefined
    },
    initialDataUpdatedAt: 0,
    // Dropped as soon as the sheet closes: a kept "not found" (from a delete
    // later undone) would otherwise greet the next open of the same event.
    gcTime: 0,
    select: (list): CalendarEvent | null => {
      const wire = list.find((e) => e.id === id)
      return wire ? parseEvent(wire) : null
    },
    enabled: spaceId !== null && id !== "",
  })
}

/** After any write: every window, search and history of the space refetch. */
function useRefreshEvents() {
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.events(spaceId) }),
      queryClient.invalidateQueries({
        queryKey: ["space", spaceId, "event-search"],
      }),
      queryClient.invalidateQueries({
        queryKey: ["space", spaceId, "event-activity"],
      }),
    ])
}

export function useCreateEvent() {
  const spaceId = useActiveSpaceId()
  const refresh = useRefreshEvents()
  return useMutation({
    mutationFn: async (input: EventInput) =>
      (
        await unwrap(
          api.api.spaces.events.$post(
            {
              json: {
                ...serializeEventInput(input),
                ...(input.templateId ? { templateId: input.templateId } : {}),
              },
            },
            forSpace(spaceId)
          )
        )
      ).event,
    onSettled: refresh,
  })
}

export function useUpdateEvent() {
  const spaceId = useActiveSpaceId()
  const refresh = useRefreshEvents()
  return useMutation({
    mutationFn: async (input: {
      event: CalendarEvent
      values: EventInput
      scope?: SeriesScope
    }) =>
      (
        await unwrap(
          api.api.spaces.events[":id"].$put(
            {
              param: { id: input.event.eventId },
              json: {
                ...serializeEventInput(input.values),
                ...(input.event.series
                  ? {
                      scope: input.scope ?? "this",
                      occurrence: input.event.series.occurrence.toISOString(),
                    }
                  : {}),
              },
            },
            forSpace(spaceId)
          )
        )
      ).event,
    onSettled: refresh,
  })
}

export function useDeleteEvent() {
  const spaceId = useActiveSpaceId()
  const refresh = useRefreshEvents()
  return useMutation({
    mutationFn: async (input: {
      event: CalendarEvent
      scope?: SeriesScope
    }) => {
      await unwrap(
        api.api.spaces.events[":id"].$delete(
          {
            param: { id: input.event.eventId },
            query: input.event.series
              ? {
                  scope: input.scope ?? "this",
                  occurrence: input.event.series.occurrence.toISOString(),
                }
              : {},
          },
          forSpace(spaceId)
        )
      )
      return input.event
    },
    onSettled: refresh,
  })
}

/** Undo of a deleted single event (the server keeps it for 24 h). */
export function useRestoreEvent() {
  const spaceId = useActiveSpaceId()
  const refresh = useRefreshEvents()
  return useMutation({
    mutationFn: async (eventId: string) =>
      unwrap(
        api.api.spaces.events[":id"].restore.$post(
          { param: { id: eventId } },
          forSpace(spaceId)
        )
      ),
    onSettled: refresh,
  })
}
