import {
  parseDateKey,
  isRangeView,
  startOfDay,
  visibleRange,
} from "@/lib/calendar/dates"
import type { CalendarView } from "@/lib/calendar/dates"
import {
  eventsQueryOptions,
  type EventsRange,
  calendarsQueryOptions,
} from "@/lib/calendar/queries"
import { parseCalendarSearch } from "@/lib/calendar/search"
import { queryClient } from "@/lib/query-client"

const DEFAULT_VIEW: CalendarView = "week"
// Same breakpoint as `useIsMobile` (packages/ui), which decides `compact`.
const COMPACT_QUERY = "(max-width: 767px)"

/**
 * The windows the calendar page will ask for on its first render: the one
 * `CalendarViews` shows and the month the mini month shows. It mirrors what
 * `useCalendarNav` reads from the URL (view, date, count; today by default),
 * so the query keys are the ones the page will use.
 */
export function initialEventRanges(
  rawSearch: Record<string, unknown>,
  today: Date,
  compact: boolean
): [EventsRange, EventsRange] {
  const search = parseCalendarSearch(rawSearch)
  const view = search.view ?? DEFAULT_VIEW
  const count = isRangeView(view) ? search.count : undefined
  const anchor = (search.date ? parseDateKey(search.date) : null) ?? today
  const day = startOfDay(anchor)

  return [
    visibleRange(view, day, { compact, count }),
    visibleRange("month", anchor),
  ]
}

/**
 * Starts the calendar's requests (calendars and the first events windows)
 * before its code has loaded. Fire and forget: it never throws and nothing
 * waits for it; the page's own queries join the same in-flight requests.
 */
export function prefetchCalendar(
  spaceId: string,
  rawSearch: Record<string, unknown>
) {
  try {
    const compact =
      typeof window !== "undefined" && window.matchMedia(COMPACT_QUERY).matches
    const ranges = initialEventRanges(
      rawSearch,
      startOfDay(new Date()),
      compact
    )

    // The window on screen goes first and alone (see `afterFirstEvents`);
    // the mini month's follows once it has arrived.
    const [shown, miniMonth] = ranges
    void queryClient.prefetchQuery(calendarsQueryOptions(spaceId))
    void queryClient
      .prefetchQuery(eventsQueryOptions(spaceId, shown))
      .finally(() => {
        void queryClient.prefetchQuery(eventsQueryOptions(spaceId, miniMonth))
      })
  } catch {
    // A prefetch is only a head start.
  }
}
