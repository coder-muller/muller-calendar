import type { QueryClient } from "@tanstack/react-query"

import type { CalendarEvent } from "@/lib/calendar/types"
import { queryKeys } from "@/lib/query-keys"

/**
 * The newest copy of an event in any cached window of the space. The first
 * window holding it is not enough: one invalidated after a move (stale, never
 * refetched) still has the old calendar and could win.
 */
export function findCachedEvent(
  queryClient: QueryClient,
  spaceId: string | null,
  id: string
): CalendarEvent | undefined {
  let best: CalendarEvent | undefined
  let bestAt = -1
  const queries = queryClient.getQueryCache().findAll({
    queryKey: queryKeys.events(spaceId),
  })
  for (const query of queries) {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- every query under `events` holds a list of events
    const list = query.state.data as CalendarEvent[] | undefined
    const found = list?.find((event) => event.id === id)
    if (found && query.state.dataUpdatedAt > bestAt) {
      best = found
      bestAt = query.state.dataUpdatedAt
    }
  }
  return best
}
