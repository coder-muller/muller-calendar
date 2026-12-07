import { useEffect, type ReactNode } from "react"
import { useQueryClient } from "@tanstack/react-query"

import { queryKeys } from "@/lib/query-keys"
import { WATCHDOG_TICK_MS } from "@/lib/realtime/constants"
import { pollDelay } from "@/lib/realtime/poll-backoff"
import {
  allKeys,
  keysForTopics,
  parseChange,
  reconnectDelay,
  scheduleInvalidation,
} from "@/lib/realtime/invalidation"
import {
  isStreamStale,
  shouldReconnectOnVisible,
} from "@/lib/realtime/liveness"
import { realtimeOrigin } from "@/lib/realtime/origin"
import { notifySpaceChanged } from "@/lib/spaces/space-header"

const FRAMES = [
  "ready",
  "change",
  "resync",
  "revoked",
  "ping",
  "max-age",
] as const

/**
 * EventSource hides the HTTP status of a refused open (401/409/503). Ask the
 * same URL once with fetch, read the status from the headers and abort before
 * any body streams. Null when the probe itself failed (network down).
 */
async function probeStatus(url: string, signal: AbortSignal) {
  const controller = new AbortController()
  const abort = () => controller.abort()
  signal.addEventListener("abort", abort)
  try {
    const response = await fetch(url, {
      cache: "no-store",
      credentials: "same-origin",
      headers: { accept: "text/event-stream" },
      signal: controller.signal,
    })
    controller.abort()
    return response.status
  } catch {
    return null
  } finally {
    signal.removeEventListener("abort", abort)
  }
}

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
    const url = `/api/spaces/realtime?space=${encodeURIComponent(space)}`

    let source: EventSource | null = null
    let disposed = false
    // Signals may have been missed (or queries fetched before the stream was
    // up): the next `ready` refetches the whole space scope. The first
    // connect starts out needing it when any space query is already cached.
    let needsFullResync = hasSpaceData()
    // The server closed at max-age on purpose: only calendars and events can
    // have moved in the few seconds between close and reopen.
    let needsLightResync = false
    let expectedClose = false
    let failures = 0
    let lastEventAt = Date.now()
    let hiddenAt: number | null = document.hidden ? Date.now() : null
    let poll: ReturnType<typeof setTimeout> | null = null
    let reopen: ReturnType<typeof setTimeout> | null = null
    const probes = new AbortController()

    function hasSpaceData() {
      return queryClient
        .getQueryCache()
        .findAll({ queryKey: [...queryKeys.spaceScope, space] })
        .some((query) => query.state.dataUpdatedAt > 0)
    }

    // The first poll comes after POLL_MS, so a brief outage behaves as
    // before; a long one backs off (30s, 60s, 120s, ...) to spare the API.
    function startPolling() {
      if (poll) return
      let polls = 0
      const tick = () => {
        scheduleInvalidation(
          queryClient,
          keysForTopics(space, ["calendars", "events"])
        )
        polls += 1
        poll = setTimeout(tick, pollDelay(polls))
      }
      poll = setTimeout(tick, pollDelay(polls))
    }

    function stopPolling() {
      if (poll) clearTimeout(poll)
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

    // Closes by hand (never trusting the browser's fixed retry) and reopens
    // through the jittered backoff. Polling covers the gap unless the server
    // announced the close.
    function drop() {
      source?.close()
      source = null
      if (expectedClose) {
        needsLightResync = true
      } else {
        needsFullResync = true
        startPolling()
      }
      scheduleReopen()
    }

    // The tab suspects the stream is stale or gone: reconnect right away.
    function reconnectNow() {
      if (disposed) return
      source?.close()
      source = null
      if (reopen) clearTimeout(reopen)
      reopen = null
      needsFullResync = true
      failures = 0
      open()
    }

    async function diagnoseRefusal() {
      const status = await probeStatus(url, probes.signal)
      if (disposed) return
      // Another tab or device switched spaces: run the recovery flow.
      if (status === 409) notifySpaceChanged()
    }

    function open() {
      if (disposed) return
      const stream = new EventSource(url)
      source = stream
      expectedClose = false
      lastEventAt = Date.now()
      let wasReady = false

      for (const frame of FRAMES) {
        stream.addEventListener(frame, () => {
          lastEventAt = Date.now()
        })
      }

      stream.addEventListener("ready", () => {
        wasReady = true
        failures = 0
        stopPolling()
        if (needsFullResync) {
          needsFullResync = false
          needsLightResync = false
          scheduleInvalidation(queryClient, allKeys(space))
        } else if (needsLightResync) {
          needsLightResync = false
          scheduleInvalidation(
            queryClient,
            keysForTopics(space, ["calendars", "events"])
          )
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

      stream.addEventListener("max-age", () => {
        expectedClose = true
      })

      // Removed from the space (or it was deleted): refresh who I am and
      // where I belong, and the space-recovery flow moves me out.
      stream.addEventListener("revoked", () => {
        scheduleInvalidation(queryClient, [
          queryKeys.mySpaces,
          queryKeys.current(space),
        ])
        expectedClose = false
        drop()
      })

      stream.addEventListener("error", () => {
        if (source !== stream) return
        // An open that never reached `ready` may have been refused.
        if (!wasReady) void diagnoseRefusal()
        drop()
      })
    }

    // Silence for two heartbeats means a half-open socket the browser has
    // not noticed.
    const watchdog = setInterval(() => {
      if (!source || !isStreamStale(Date.now(), lastEventAt)) return
      expectedClose = false
      drop()
    }, WATCHDOG_TICK_MS)

    function onOnline() {
      reconnectNow()
    }

    function onVisibility() {
      if (document.hidden) {
        hiddenAt = Date.now()
        return
      }
      const wasHiddenAt = hiddenAt
      hiddenAt = null
      if (shouldReconnectOnVisible(wasHiddenAt, Date.now())) reconnectNow()
    }

    window.addEventListener("online", onOnline)
    document.addEventListener("visibilitychange", onVisibility)
    open()

    return () => {
      disposed = true
      source?.close()
      stopPolling()
      clearInterval(watchdog)
      if (reopen) clearTimeout(reopen)
      probes.abort()
      window.removeEventListener("online", onOnline)
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [spaceId, queryClient])

  return children
}
