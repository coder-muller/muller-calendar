import { useEffect, type ReactNode } from "react"
import { useQueryClient } from "@tanstack/react-query"

import { queryKeys } from "@/lib/query-keys"
import { POLL_MS } from "@/lib/realtime/constants"
import {
  allKeys,
  keysForTopics,
  parseChange,
  reconnectDelay,
  scheduleInvalidation,
} from "@/lib/realtime/invalidation"
import { realtimeOrigin } from "@/lib/realtime/origin"

/**
 * One EventSource per tab for the active space. The server only says that
 * something changed; the data is refetched through the normal, access-checked
 * queries. Not signed in, or no space: no stream.
 */
export function RealtimeProvider({
  spaceId,
  children,
}: {
  spaceId: string | null
  children: ReactNode
}) {
  const queryClient = useQueryClient()

  useEffect(() => {
    if (!spaceId) return undefined
    const space = spaceId

    let source: EventSource | null = null
    let disposed = false
    // The stream broke at some point: signals may have been missed, so the
    // next `ready` refetches everything.
    let needsResync = false
    let failures = 0
    let poll: ReturnType<typeof setInterval> | null = null
    let reopen: ReturnType<typeof setTimeout> | null = null

    function startPolling() {
      if (poll) return
      poll = setInterval(() => {
        scheduleInvalidation(
          queryClient,
          keysForTopics(space, ["calendars", "events"])
        )
      }, POLL_MS)
    }

    function stopPolling() {
      if (poll) clearInterval(poll)
      poll = null
    }

    function scheduleReopen() {
      if (reopen || disposed) return
      reopen = setTimeout(() => {
        reopen = null
        open()
      }, reconnectDelay(failures))
      failures += 1
    }

    function open() {
      if (disposed) return
      const stream = new EventSource(
        `/api/spaces/realtime?space=${encodeURIComponent(space)}`
      )
      source = stream

      stream.addEventListener("ready", () => {
        failures = 0
        stopPolling()
        if (needsResync) {
          needsResync = false
          scheduleInvalidation(queryClient, allKeys(space))
        }
      })

      stream.addEventListener("change", (event) => {
        const { topics, origin } = parseChange(event.data)
        // This tab made the change and already refreshed what it touched.
        if (origin === realtimeOrigin || topics.length === 0) return
        scheduleInvalidation(queryClient, keysForTopics(space, topics))
      })

      stream.addEventListener("resync", () => {
        scheduleInvalidation(queryClient, allKeys(space))
      })

      // Removed from the space (or it was deleted): refresh who I am and
      // where I belong, and the space-recovery flow moves me out.
      stream.addEventListener("revoked", () => {
        stream.close()
        needsResync = true
        scheduleInvalidation(queryClient, [
          queryKeys.mySpaces,
          queryKeys.current(space),
        ])
        startPolling()
        scheduleReopen()
      })

      stream.addEventListener("error", () => {
        needsResync = true
        startPolling()
        // The browser retries a dropped stream by itself. A refused one
        // (401, 409, 503) it closes for good; reopen it after a backoff.
        if (stream.readyState === EventSource.CLOSED) {
          stream.close()
          scheduleReopen()
        }
      })
    }

    open()

    return () => {
      disposed = true
      source?.close()
      stopPolling()
      if (reopen) clearTimeout(reopen)
    }
  }, [spaceId, queryClient])

  return children
}
