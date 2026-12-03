import { Hono } from "hono"

import { ApiError } from "../http/errors"
import type { SpaceEnv } from "../spaces/context"
import { assertSpaceUnchanged } from "../spaces/space-header"
import {
  HEARTBEAT_MS,
  RETRY_HINT_MS,
  STREAM_BACKLOG_LIMIT,
  STREAM_MAX_AGE_MS,
} from "./constants"
import {
  isAtCapacity,
  isUserAtCapacity,
  subscribe,
  type RoomEvent,
} from "./rooms"

const encoder = new TextEncoder()

function frame(event: string, data: unknown) {
  return encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
}

function frameOf(event: RoomEvent) {
  if (event.type === "change") {
    return frame("change", {
      topics: event.topics,
      at: event.at,
      origin: event.origin ?? null,
    })
  }
  return frame(event.type, { at: Date.now() })
}

type BunServerLike = { timeout(request: Request, seconds: number): void }

function isBunServer(value: unknown): value is BunServerLike {
  return (
    typeof value === "object" &&
    value !== null &&
    "timeout" in value &&
    typeof value.timeout === "function"
  )
}

/**
 * `GET /api/spaces/realtime?space=<id>`, mounted under the spaces chain
 * (session, same space, membership). EventSource cannot send `x-space-id`, so
 * the space rides in the query and must equal the session's active space.
 *
 * Frames: `ready`, `change`, `resync`, `revoked`, plus `ping` every 25 s and
 * `max-age` right before the 15-minute close (both with `{}` data), which a
 * client uses to tell a live stream from a dead one.
 */
export const realtimeRoutes = new Hono<SpaceEnv>().get("/", (c) => {
  const claimed = c.req.query("space")
  if (!claimed) {
    throw new ApiError(400, "INVALID_INPUT", "The space query is required")
  }
  assertSpaceUnchanged(claimed, c.var.session.activeOrganizationId)

  // Refusing before the stream matters: an EventSource retries a stream that
  // closes but gives up on a non-200, so a full process sends the tab to
  // polling instead of into a connect-and-drop loop.
  const userId = c.var.user.id
  if (isAtCapacity() || isUserAtCapacity(userId)) {
    return c.json(
      { code: "REALTIME_FULL", message: "Too many open streams" },
      503,
      { "Retry-After": "30" }
    )
  }

  // Bun.serve closes any connection idle for `idleTimeout` seconds (default
  // 10), which is shorter than the 25 s heartbeat and would cut every stream.
  // Turning it off for this request alone keeps the protection for the rest.
  if (isBunServer(c.env)) c.env.timeout(c.req.raw, 0)

  const { organizationId } = c.var.space
  const request = c.req.raw
  let closeStream: (() => void) | null = null

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false
      let release: (() => void) | null = null

      // The one teardown path: abort, max age, a dead controller, a revoke
      // and the runtime cancelling the body all end up here.
      function close() {
        if (closed) return
        closed = true
        clearInterval(heartbeat)
        clearTimeout(maxAge)
        request.signal.removeEventListener("abort", close)
        release?.()
        release = null
        try {
          controller.close()
        } catch {
          // Already closed by the runtime.
        }
      }

      function send(chunk: Uint8Array) {
        if (closed) return
        // A reader that stopped reading: drop it instead of buffering.
        if (
          controller.desiredSize !== null &&
          controller.desiredSize < STREAM_BACKLOG_LIMIT
        ) {
          close()
          return
        }
        try {
          controller.enqueue(chunk)
        } catch {
          close()
        }
      }

      const heartbeat = setInterval(() => {
        send(frame("ping", {}))
      }, HEARTBEAT_MS)
      // Authorization is resolved once, at connect; ending the stream makes
      // the browser reconnect and authenticate again.
      const maxAge = setTimeout(() => {
        send(frame("max-age", {}))
        close()
      }, STREAM_MAX_AGE_MS)
      closeStream = close

      const unsubscribe = subscribe(organizationId, userId, (event) => {
        send(frameOf(event))
        if (event.type === "revoked") close()
      })
      // The slot was free a moment ago and is not any more: closing without a
      // frame lets the browser retry, where the check above answers 503.
      if (!unsubscribe) {
        close()
        return
      }
      release = unsubscribe

      if (request.signal.aborted) {
        close()
        return
      }
      request.signal.addEventListener("abort", close)
      send(encoder.encode(`retry: ${RETRY_HINT_MS}\n\n`))
      send(frame("ready", { at: Date.now() }))
    },
    cancel() {
      closeStream?.()
    },
  })

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      // Tells nginx-style proxies not to buffer; Traefik does not.
      "X-Accel-Buffering": "no",
    },
  })
})
