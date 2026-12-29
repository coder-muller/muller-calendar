import {
  keepPreviousData,
  queryOptions,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import { useEffect, useMemo } from "react"
import { addMonths, startOfMonth, visibleRange } from "web/calendar/dates"
import {
  parseEvent,
  type Calendar,
  type VisibleEvent,
  type WireEvent,
} from "web/calendar/types"

import { useActiveSpaceId, useCurrentSpace } from "@/features/spaces/api"
import { api, getBelievedSpaceId, SPACE_HEADER, unwrap } from "@/lib/api"
import { queryKeys } from "@/lib/query-keys"
import { freshnessOf } from "./freshness"
import { eventColors, withAlpha, type ColorScheme } from "@/theme/tokens"
import { useTheme } from "@/theme/use-theme"

export type { VisibleEvent }

/** The space a request belongs to, pinned so a switch never caches A's data under B. */
function forSpace(spaceId: string | null, signal?: AbortSignal) {
  if (spaceId === null || getBelievedSpaceId() !== spaceId) {
    throw new Error("SPACE_MISMATCH")
  }
  return { headers: { [SPACE_HEADER]: spaceId }, init: { signal } }
}

function calendarsQuery(spaceId: string | null) {
  return queryOptions({
    queryKey: queryKeys.calendars(spaceId),
    queryFn: async ({ signal }): Promise<Calendar[]> =>
      (
        await unwrap(
          api.api.spaces.calendars.$get({}, forSpace(spaceId, signal))
        )
      ).calendars,
    enabled: spaceId !== null,
  })
}

export function useCalendars() {
  return useQuery(calendarsQuery(useActiveSpaceId()))
}

export type EventsRange = { start: Date; end: Date }

/**
 * Events overlapping a window (the API allows up to 62 days). The cache keeps
 * the wire shape (plain strings) so it survives being persisted to disk;
 * `select` turns it into dates for the screens.
 */
function eventsQuery(spaceId: string | null, range: EventsRange) {
  const from = range.start.toISOString()
  const to = range.end.toISOString()
  return queryOptions({
    queryKey: queryKeys.eventsRange(spaceId, from, to),
    queryFn: async ({ signal }): Promise<WireEvent[]> =>
      (
        await unwrap(
          api.api.spaces.events.$get(
            { query: { from, to } },
            forSpace(spaceId, signal)
          )
        )
      ).events,
    enabled: spaceId !== null,
  })
}

const parseAll = (wire: WireEvent[]) => wire.map(parseEvent)

/**
 * Events of the calendars I have not hidden, each with its calendar, trimmed
 * to the window. The previous window stays on screen while the next loads.
 */
export function useVisibleEvents(range: EventsRange) {
  const spaceId = useActiveSpaceId()
  const events = useQuery({
    ...eventsQuery(spaceId, range),
    select: parseAll,
    placeholderData: keepPreviousData,
    // Others' changes show up within a minute while the app is open (the web
    // has a live stream; here focus, reconnect and this interval cover it).
    refetchInterval: 60_000,
  })
  const calendars = useCalendars()
  const startMs = range.start.getTime()
  const endMs = range.end.getTime()

  const data = useMemo<VisibleEvent[]>(() => {
    const byId = new Map((calendars.data ?? []).map((c) => [c.id, c]))
    const visible: VisibleEvent[] = []
    for (const event of events.data ?? []) {
      const calendar = byId.get(event.calendarId)
      if (!calendar || calendar.hidden) continue
      if (event.start.getTime() >= endMs || event.end.getTime() <= startMs) {
        continue
      }
      visible.push({ ...event, calendar })
    }
    return visible.toSorted(
      (a, b) =>
        Number(b.allDay) - Number(a.allDay) ||
        a.start.getTime() - b.start.getTime() ||
        a.title.localeCompare(b.title, "pt-BR")
    )
  }, [events.data, calendars.data, startMs, endMs])

  return {
    data,
    isPending: events.isPending || calendars.isPending,
    isFetching: events.isFetching,
    isError: events.isError || calendars.isError,
    error: events.error ?? calendars.error,
    freshness: freshnessOf(events),
    refetch: events.refetch,
  }
}

/**
 * Warms the month grids before and after `month`, so a swipe shows data at
 * once. Waits a beat so the visible window goes first.
 */
export function usePrefetchAround(month: Date) {
  const spaceId = useActiveSpaceId()
  const queryClient = useQueryClient()
  const monthMs = startOfMonth(month).getTime()
  useEffect(() => {
    if (!spaceId) return undefined
    const timer = setTimeout(() => {
      for (const offset of [-1, 1]) {
        const range = visibleRange(
          "month",
          addMonths(new Date(monthMs), offset)
        )
        void queryClient.prefetchQuery(eventsQuery(spaceId, range))
      }
    }, 400)
    return () => clearTimeout(timer)
  }, [spaceId, queryClient, monthMs])
}

export type EventColor = { solid: string; soft: string }

/** The space's palette (soft pastels or "vivid") in the current appearance. */
export function useEventPalette() {
  const { scheme } = useTheme()
  const { data } = useCurrentSpace()
  const palette = data?.space.eventPalette === "vivid" ? "vivid" : "soft"
  return useMemo(() => paletteFor(palette, scheme), [palette, scheme])
}

function paletteFor(palette: "soft" | "vivid", scheme: ColorScheme) {
  const set = eventColors[palette][scheme]
  return (calendar: Pick<Calendar, "color">): EventColor => ({
    solid: set.colors[calendar.color],
    soft: withAlpha(set.colors[calendar.color], set.tint),
  })
}
