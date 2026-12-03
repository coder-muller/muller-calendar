import { sql } from "drizzle-orm"
import type { Context } from "hono"

import { getDb } from "../db"
import { REALTIME_CHANNEL } from "./constants"
import {
  encodeNotification,
  ORIGIN_HEADER,
  parseOrigin,
  type Notification,
  type RealtimeTopic,
} from "./message"

/**
 * NOTIFY goes out through the query pool AFTER the write has committed (the
 * routes call this once their transaction has returned), not inside it:
 * a rolled-back or failed write never announces anything, and a notified
 * process always refetches committed data. The trade-off is a crash between
 * commit and NOTIFY, which loses one signal; the polling fallback and the
 * 15-minute reconnect cover that.
 *
 * Best-effort: the mutation already succeeded, so a failure is only logged.
 * Never rejects, so callers may `void` it.
 */
async function notify(notification: Notification) {
  try {
    await getDb().execute(
      sql`select pg_notify(${REALTIME_CHANNEL}, ${encodeNotification(notification)})`
    )
  } catch (error) {
    console.error(
      "[realtime] notify failed:",
      error instanceof Error ? error.name : "unknown"
    )
  }
}

export function publishChange(input: {
  spaceId: string
  topics: RealtimeTopic[]
  origin?: string | undefined
}) {
  const { spaceId, topics, origin } = input
  return notify({
    kind: "change",
    spaceId,
    topics,
    ...(origin ? { origin } : {}),
  })
}

/** Closes the person's streams in the space (everyone's without `userId`). */
export function publishRevoke(input: { spaceId: string; userId?: string }) {
  return notify({ kind: "revoke", ...input })
}

export function publishPing() {
  return notify({ kind: "ping" })
}

/** `publishChange` for the caller's active space, echoing their tab's origin. */
export function publishFromRequest(
  c: Context,
  spaceId: string,
  topics: RealtimeTopic[]
) {
  return publishChange({
    spaceId,
    topics,
    origin: parseOrigin(c.req.header(ORIGIN_HEADER)),
  })
}
