import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { searchTerms } from "api/calendar-shared"
import { useEffect, useState } from "react"
import { parseEvent, type WireEvent } from "web/calendar/types"

import { useActiveSpaceId } from "@/features/spaces/api"
import { api, getBelievedSpaceId, SPACE_HEADER, unwrap } from "@/lib/api"
import { queryKeys } from "@/lib/query-keys"

const DEBOUNCE_MS = 200
const LIMIT = 50

/** The text settles for 200 ms before it is searched (one request per pause). */
function useDebounced(value: string) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [value])
  return settled
}

/**
 * Events of the space matching every word (title, description, links or the
 * calendar's name), nearest first, as the web's ⌘K search. The previous
 * answer stays while the next one loads, so the list never blinks.
 */
export function useEventSearch(text: string) {
  const spaceId = useActiveSpaceId()
  const q = useDebounced(text.trim().slice(0, 100))
  const query = useQuery({
    queryKey: queryKeys.eventSearch(spaceId, q),
    queryFn: async ({ signal }): Promise<WireEvent[]> => {
      if (spaceId === null || getBelievedSpaceId() !== spaceId) {
        throw new Error("SPACE_MISMATCH")
      }
      return (
        await unwrap(
          api.api.spaces.events.search.$get(
            { query: { q, limit: String(LIMIT) } },
            { headers: { [SPACE_HEADER]: spaceId }, init: { signal } }
          )
        )
      ).events
    },
    select: (list) => list.map(parseEvent),
    enabled: spaceId !== null && q.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  })
  return { ...query, terms: searchTerms(q), settled: q === text.trim() }
}
