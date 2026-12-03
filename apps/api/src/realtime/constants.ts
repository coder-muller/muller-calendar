/** The Postgres channel every API process LISTENs on and NOTIFYs to. */
export const REALTIME_CHANNEL = "calendar_realtime"

/** Comment frame that keeps proxies from closing an idle stream. */
export const HEARTBEAT_MS = 25_000

/**
 * A stream is authorized once, at connect. Ending it on a schedule bounds how
 * long a revoked session keeps receiving signals: the browser reconnects and
 * authenticates again.
 */
export const STREAM_MAX_AGE_MS = 15 * 60 * 1000

/** Ceiling on concurrent streams one process holds; the 1001st gets a 503. */
export const MAX_STREAMS = 1000

/** The listener checks its connection this often, with a NOTIFY to itself. */
export const LISTENER_PING_MS = 30_000

/** No notification (not even our own ping) for this long: the LISTEN is dead. */
export const LISTENER_STALE_MS = 80_000
