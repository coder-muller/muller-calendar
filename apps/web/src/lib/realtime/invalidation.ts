import type { QueryClient, QueryKey } from "@tanstack/react-query"

import { queryKeys } from "@/lib/query-keys"
import {
  COALESCE_MS,
  REALTIME_TOPICS,
  RECONNECT_BASE_MS,
  RECONNECT_MAX_MS,
  type RealtimeTopic,
} from "@/lib/realtime/constants"

/** The query prefixes a topic makes stale. */
export function keysForTopics(
  spaceId: string,
  topics: readonly RealtimeTopic[]
): QueryKey[] {
  const keys: QueryKey[] = []
  for (const topic of topics) {
    if (topic === "calendars") {
      // The holidays setting lives with the calendars: turning it on or off
      // adds or removes a calendar. A history names calendars, so it follows.
      keys.push(
        queryKeys.calendars(spaceId),
        queryKeys.holidays(spaceId),
        queryKeys.eventActivities(spaceId),
        // A calendar's name is searchable, and its visibility scopes a search.
        queryKeys.eventSearches(spaceId),
        // Deleting a calendar clears it from the templates that named it.
        queryKeys.templates(spaceId),
        // Every change is also a line in the audit log.
        queryKeys.audit(spaceId)
      )
    } else if (topic === "events") {
      // A change to an event is also a new line in its history.
      keys.push(
        queryKeys.events(spaceId),
        queryKeys.exportEventsAll(spaceId),
        queryKeys.eventSearches(spaceId),
        queryKeys.eventActivities(spaceId),
        queryKeys.audit(spaceId)
      )
    } else if (topic === "templates") {
      keys.push(
        queryKeys.templates(spaceId),
        // Every change is also a line in the audit log.
        queryKeys.audit(spaceId)
      )
    } else {
      keys.push(
        queryKeys.current(spaceId),
        queryKeys.members(spaceId),
        // A member's access decides which calendars a search may read.
        queryKeys.eventSearches(spaceId),
        // A history names members, with their avatars.
        queryKeys.eventActivities(spaceId),
        queryKeys.audit(spaceId),
        queryKeys.mySpaces
      )
    }
  }
  return keys
}

/** Everything scoped to the space, plus the list of my spaces. */
export function allKeys(spaceId: string): QueryKey[] {
  return [[...queryKeys.spaceScope, spaceId], queryKeys.mySpaces]
}

function isTopic(value: unknown): value is RealtimeTopic {
  return REALTIME_TOPICS.some((topic) => topic === value)
}

/** The `change` frame's data; a malformed one yields no topics. */
export function parseChange(data: string): {
  topics: RealtimeTopic[]
  origin: string | null
} {
  try {
    const parsed: unknown = JSON.parse(data)
    if (typeof parsed !== "object" || parsed === null) {
      return { topics: [], origin: null }
    }
    const topics =
      "topics" in parsed && Array.isArray(parsed.topics)
        ? parsed.topics.filter(isTopic)
        : []
    const origin =
      "origin" in parsed && typeof parsed.origin === "string"
        ? parsed.origin
        : null
    return { topics, origin }
  } catch {
    return { topics: [], origin: null }
  }
}

/** Exponential backoff with full jitter for streams that must be reopened by hand. */
export function reconnectDelay(failures: number, random = Math.random()) {
  const ceiling = Math.min(RECONNECT_BASE_MS * 2 ** failures, RECONNECT_MAX_MS)
  return Math.round(ceiling / 2 + (random * ceiling) / 2)
}

type Batch = Map<string, QueryKey>

const batches = new WeakMap<QueryClient, Batch>()

function flush(queryClient: QueryClient) {
  const batch = batches.get(queryClient)
  batches.delete(queryClient)
  if (!batch) return

  // A hidden tab only marks queries stale; they refetch when it is shown
  // again, so nothing is fetched for pixels nobody sees.
  const refetchType = document.hidden ? "none" : "active"
  for (const queryKey of batch.values()) {
    void queryClient.invalidateQueries({ queryKey, refetchType })
  }
}

/**
 * Collects signals for COALESCE_MS and invalidates each distinct prefix once.
 * Every write behind a signal has already committed when it arrives, so the
 * round that follows reads it.
 */
export function scheduleInvalidation(
  queryClient: QueryClient,
  queryKeysToInvalidate: readonly QueryKey[]
) {
  let batch = batches.get(queryClient)
  if (!batch) {
    batch = new Map()
    batches.set(queryClient, batch)
    setTimeout(() => flush(queryClient), COALESCE_MS)
  }
  for (const key of queryKeysToInvalidate) {
    batch.set(JSON.stringify(key), key)
  }
}
