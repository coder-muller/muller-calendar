/** Header every `/api/spaces/*` mutation carries so the server can echo it back. */
export const REALTIME_ORIGIN_HEADER = "x-realtime-origin"

/** Signals arriving within this window share one refetch round. */
export const COALESCE_MS = 200

/** While the stream is down, calendars and events refetch this often. */
export const POLL_MS = 30_000

/** Reconnect delay for a stream the browser gave up on (401/409/503). */
export const RECONNECT_BASE_MS = 5_000
export const RECONNECT_MAX_MS = 120_000

export const REALTIME_TOPICS = ["calendars", "events", "space"] as const

export type RealtimeTopic = (typeof REALTIME_TOPICS)[number]
