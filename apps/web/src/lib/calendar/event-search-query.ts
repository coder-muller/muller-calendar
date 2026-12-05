import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { SEARCH_QUERY_MAX } from "api/calendar-shared"
import { useEffect, useState } from "react"

import { api, unwrap } from "@/lib/api"
import { spaceRequest } from "@/lib/calendar/queries"
import { parseEvent } from "@/lib/calendar/types"
import type { CalendarEvent, WireEvent } from "@/lib/calendar/types"
import { queryKeys } from "@/lib/query-keys"
import { useActiveSpaceId } from "@/lib/spaces/use-active-space-id"

/** How long typing must pause before a request is made. */
const DEBOUNCE_MS = 120

/** `value`, once it has stopped changing for `delay` ms. */
function useDebounced<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay)
    return () => window.clearTimeout(timer)
  }, [value, delay])
  return debounced
}

/** What the server is asked: trimmed, and no longer than it accepts. */
function normalizeSearchText(text: string) {
  // Cut at the server's limit without leaving half of a surrogate pair.
  const cut = text
    .trim()
    .slice(0, SEARCH_QUERY_MAX)
    .replace(/[\uD800-\uDBFF]$/, "")
  return cut.trim()
}

/**
 * The global event search: `text` as typed, `limit` results at most. Results
 * come ordered by the server (upcoming first, then past, latest first) and
 * only from calendars I can see and have not hidden.
 *
 * `settled` is true once what is in `events` answers exactly the text typed
 * (no request waiting on the pause, none in flight): only then is an empty
 * list "no results". Until then the previous answer stays on screen.
 */
export function useEventSearch(text: string, limit: number) {
  const spaceId = useActiveSpaceId()
  const typed = normalizeSearchText(text)
  const q = useDebounced(typed, typed === "" ? 0 : DEBOUNCE_MS)

  const query = useQuery({
    queryKey: queryKeys.eventSearch(spaceId, q, limit),
    queryFn: async ({
      signal,
    }): Promise<{ events: CalendarEvent[]; hasMore: boolean }> => {
      const { events, hasMore } = await unwrap(
        api.api.spaces.events.search.$get(
          { query: { q, limit: String(limit) } },
          spaceRequest(spaceId, signal)
        )
      )
      return {
        events: events.map((event: WireEvent) => parseEvent(event)),
        hasMore,
      }
    },
    enabled: spaceId !== null && q !== "",
    placeholderData: keepPreviousData,
  })

  const active = typed !== ""
  return {
    /** What was asked of the server (the debounced text). */
    q,
    events: active ? (query.data?.events ?? []) : [],
    hasMore: active && (query.data?.hasMore ?? false),
    isError: active && q === typed && query.isError,
    /** The answer on screen is not (yet) the one for the text typed. */
    settled:
      active && q === typed && query.isSuccess && !query.isPlaceholderData,
    /** Nothing to show yet for a typed text: the first answer is on its way. */
    loading: active && query.data === undefined && !query.isError,
  }
}
