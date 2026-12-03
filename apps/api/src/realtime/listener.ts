import postgres from "postgres"

import { getEnv } from "../env"
import {
  LISTENER_PING_MS,
  LISTENER_STALE_MS,
  REALTIME_CHANNEL,
} from "./constants"
import { parseNotification } from "./message"
import { publishPing } from "./publish"
import { dispatch, resyncAll } from "./rooms"

type ListenerState = {
  started: boolean
  client: ReturnType<typeof postgres> | null
  /** A retry is already scheduled; nothing else may start one. */
  retrying: boolean
  attempt: number
  lastSeenAt: number
}

// On globalThis so `bun --hot` does not start a second listener.
const globalRef = globalThis as typeof globalThis & {
  calendarRealtimeListener?: ListenerState
}

const BASE_DELAY_MS = 1_000
const MAX_DELAY_MS = 30_000

/** Exponential backoff with jitter, so replicas do not retry in lockstep. */
export function backoffDelay(attempt: number, random = Math.random()) {
  const ceiling = Math.min(BASE_DELAY_MS * 2 ** attempt, MAX_DELAY_MS)
  return Math.round(ceiling / 2 + (random * ceiling) / 2)
}

function stateOf(): ListenerState {
  globalRef.calendarRealtimeListener ??= {
    started: false,
    client: null,
    retrying: false,
    attempt: 0,
    lastSeenAt: Date.now(),
  }
  return globalRef.calendarRealtimeListener
}

function connect(state: ListenerState) {
  // Its own client with a single connection: LISTEN holds a connection for as
  // long as the process lives, so it must never come out of the query pool.
  const client = postgres(getEnv().DATABASE_URL, {
    max: 1,
    connection: { TimeZone: "UTC" },
    onnotice: () => {},
  })
  state.client = client

  client
    .listen(
      REALTIME_CHANNEL,
      (payload) => {
        state.lastSeenAt = Date.now()
        const notification = parseNotification(payload)
        if (notification) dispatch(notification)
      },
      // Runs on the first LISTEN and again each time postgres.js manages to
      // re-establish it after a drop. Either way streams that are already open
      // may have missed notifications (at boot there are none, so it is free).
      () => {
        state.attempt = 0
        state.lastSeenAt = Date.now()
        resyncAll()
      }
    )
    .catch((error: unknown) => {
      console.error(
        "[realtime] listen failed:",
        error instanceof Error ? error.name : "unknown"
      )
      void restart(state)
    })
}

async function restart(state: ListenerState) {
  if (state.retrying) return
  state.retrying = true

  const old = state.client
  state.client = null
  // postgres.js cannot tell us its listen connection died for good, so the
  // old client is torn down and a fresh one built after the backoff.
  await old?.end({ timeout: 1 }).catch(() => {})

  const delay = backoffDelay(state.attempt)
  state.attempt += 1
  setTimeout(() => {
    state.retrying = false
    connect(state)
  }, delay).unref()
}

/**
 * Starts this process's one LISTEN connection (idempotent). A NOTIFY to
 * ourselves every 30 s proves the connection is alive: postgres.js re-listens
 * by itself after most drops, but if that fails silently the channel would go
 * deaf, so no traffic for 80 s rebuilds the connection with backoff.
 */
export function startRealtimeListener() {
  const state = stateOf()
  if (state.started) return
  state.started = true

  connect(state)
  setInterval(() => {
    void publishPing()
    if (state.client && Date.now() - state.lastSeenAt > LISTENER_STALE_MS) {
      console.error("[realtime] listener went quiet, reconnecting")
      void restart(state)
    }
  }, LISTENER_PING_MS).unref()
}
