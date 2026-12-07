import {
  keepPreviousData,
  queryOptions,
  skipToken,
  useQuery,
} from "@tanstack/react-query"
import { useMemo, useState } from "react"

import { api, unwrap } from "@/lib/api"
import { parseActivity, type ActivityEntry } from "@/lib/calendar/activity"
import { shareEvents } from "@/lib/calendar/share-events"
import { parseEvent } from "@/lib/calendar/types"
import type {
  Calendar,
  CalendarEvent,
  VisibleEvent,
  WireEvent,
} from "@/lib/calendar/types"
import { markFirstScreenReady } from "@/lib/idle"
import { queryKeys } from "@/lib/query-keys"
import { getBelievedSpaceId, SPACE_HEADER } from "@/lib/spaces/space-header"
import { useActiveSpaceId } from "@/lib/spaces/use-active-space-id"

export type EventsRange = { start: Date; end: Date }

/** The space of a request is no longer the one this tab believes in. */
class SpaceMismatchError extends Error {
  constructor() {
    super("SPACE_MISMATCH")
    this.name = "SpaceMismatchError"
  }
}

/**
 * Options that pin a request to the space its query key (or mutation) was
 * made for, instead of whatever space is believed when the request is sent.
 * Throws when the two already differ, so a request for space A is never
 * cached under A after a switch to B.
 */
export function spaceRequest(spaceId: string | null, signal?: AbortSignal) {
  if (spaceId === null || getBelievedSpaceId() !== spaceId) {
    throw new SpaceMismatchError()
  }
  return { headers: { [SPACE_HEADER]: spaceId }, init: { signal } }
}

export function calendarsQueryOptions(spaceId: string | null) {
  return queryOptions({
    queryKey: queryKeys.calendars(spaceId),
    queryFn: async ({ signal }): Promise<Calendar[]> =>
      (
        await unwrap(
          api.api.spaces.calendars.$get({}, spaceRequest(spaceId, signal))
        )
      ).calendars,
    enabled: spaceId !== null,
  })
}

/** Shared first, then my private ones (the API's order). */
export function useCalendars() {
  return useQuery(calendarsQueryOptions(useActiveSpaceId()))
}

/** How long later events requests wait for the first one at most. */
const FIRST_EVENTS_MAX_WAIT_MS = 3000

/**
 * Only the first events request of a page load goes out at once; the others
 * (the mini month, the neighbouring weeks) wait for it to settle. They share
 * the connection's bandwidth, and on a slow network the window on screen
 * would otherwise arrive last, behind data nobody is looking at yet. The wait
 * is bounded: a first request that stalls (a prefetch nobody observes, a dead
 * connection) lets the others go after `maxWaitMs` anyway.
 */
export function createEventsGate(maxWaitMs: number) {
  let released: Promise<void> | null = null

  return function afterFirstEvents<T>(
    run: () => Promise<T>,
    signal?: AbortSignal
  ) {
    if (released === null) {
      const first = run()
      released = new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, maxWaitMs)
        const release = () => {
          clearTimeout(timer)
          resolve()
        }
        first.then(release, release)
      })
      return first
    }
    return released.then(() => {
      signal?.throwIfAborted()
      return run()
    })
  }
}

const afterFirstEvents = createEventsGate(FIRST_EVENTS_MAX_WAIT_MS)

/**
 * Events overlapping `range` (at most 62 days). The server pads the window by
 * a day, so `useVisibleEvents` is what trims it to the exact range.
 */
export function eventsQueryOptions(spaceId: string | null, range: EventsRange) {
  const from = range.start.toISOString()
  const to = range.end.toISOString()

  return queryOptions({
    queryKey: queryKeys.eventsRange(spaceId, from, to),
    queryFn: ({ signal }): Promise<CalendarEvent[]> =>
      afterFirstEvents(async () => {
        const { events } = await unwrap(
          api.api.spaces.events.$get(
            { query: { from, to } },
            spaceRequest(spaceId, signal)
          )
        )
        const parsed = events.map((event: WireEvent) => parseEvent(event))
        // The first screen has its data: deferred preloads may start now.
        markFirstScreenReady()
        return parsed
      }, signal),
    // Dates defeat TanStack's own sharing: keep the objects of unchanged events.
    structuralSharing: shareEvents,
    enabled: spaceId !== null,
  })
}

/** A lookup is only worth keeping for the next open of what asked for it. */
const LOOKUP_GC_MS = 60_000

/**
 * The current state of a few events by id (at most 10), for what remembers
 * events without their window (the search recents). An id the calendar no
 * longer has, or that I cannot see, is absent from the list. Its key lives
 * under the events prefix, so what refreshes the windows refreshes it too.
 */
export function eventsLookupQueryOptions(
  spaceId: string | null,
  ids: readonly string[]
) {
  const sorted = [...new Set(ids)].toSorted()

  return queryOptions({
    queryKey: queryKeys.eventsLookup(spaceId, sorted),
    queryFn: async ({ signal }): Promise<CalendarEvent[]> =>
      (
        await unwrap(
          api.api.spaces.events.lookup.$get(
            { query: { ids: sorted } },
            spaceRequest(spaceId, signal)
          )
        )
      ).events.map((event: WireEvent) => parseEvent(event)),
    structuralSharing: shareEvents,
    gcTime: LOOKUP_GC_MS,
    enabled: spaceId !== null && sorted.length > 0,
  })
}

/** The previous window stays on screen while the next one loads. */
function useEvents(range: EventsRange) {
  const spaceId = useActiveSpaceId()

  return useQuery({
    ...eventsQueryOptions(spaceId, range),
    placeholderData: keepPreviousData,
  })
}

/**
 * Gives an event its calendar, handing back the very same object while both
 * are the ones it was made from: the views' identity-based reuse (month items,
 * cards, placements) only works if a recompute does not rebuild every event.
 */
export function createVisibleCache() {
  const cache = new WeakMap<
    CalendarEvent,
    { calendar: Calendar; visible: VisibleEvent }
  >()
  return (event: CalendarEvent, calendar: Calendar): VisibleEvent => {
    const hit = cache.get(event)
    if (hit && hit.calendar === calendar) return hit.visible
    const visible: VisibleEvent = { ...event, calendar }
    cache.set(event, { calendar, visible })
    return visible
  }
}

/**
 * Events of the calendars I have not hidden, each with its calendar, trimmed
 * to `range`. Hiding is applied here, not by the server, so the sidebar
 * checkbox takes effect without a request.
 */
export function useVisibleEvents(range: EventsRange) {
  const events = useEvents(range)
  const calendars = useCalendars()
  const startMs = range.start.getTime()
  const endMs = range.end.getTime()
  const [toVisible] = useState(createVisibleCache)

  const data = useMemo<VisibleEvent[]>(() => {
    const byId = new Map(
      (calendars.data ?? []).map((calendar) => [calendar.id, calendar])
    )
    const visible: VisibleEvent[] = []
    for (const event of events.data ?? []) {
      const calendar = byId.get(event.calendarId)
      if (!calendar || calendar.hidden) continue
      if (event.start.getTime() >= endMs || event.end.getTime() <= startMs) {
        continue
      }
      visible.push(toVisible(event, calendar))
    }
    return visible
  }, [events.data, calendars.data, startMs, endMs, toVisible])

  return {
    data,
    isPending: events.isPending || calendars.isPending,
    isFetching: events.isFetching,
    isError: events.isError || calendars.isError,
    error: events.error ?? calendars.error,
  }
}

/** A history is cheap to keep for a moment: reopening the sheet reuses it. */
const ACTIVITY_STALE_MS = 30_000

/**
 * The history of an event, newest first (at most 200 entries). `null` asks for
 * nothing. `eventId` is what the API addresses, so any occurrence of a series
 * shares one history. Realtime and the event mutations invalidate it, so an
 * open card stays current.
 */
export function useEventActivity(eventId: string | null) {
  const spaceId = useActiveSpaceId()

  return useQuery({
    queryKey: queryKeys.eventActivity(spaceId, eventId),
    queryFn:
      eventId === null
        ? skipToken
        : async ({ signal }): Promise<ActivityEntry[]> =>
            parseActivity(
              await unwrap(
                api.api.spaces.events[":id"].activity.$get(
                  { param: { id: eventId } },
                  spaceRequest(spaceId, signal)
                )
              )
            ),
    enabled: spaceId !== null,
    staleTime: ACTIVITY_STALE_MS,
  })
}
