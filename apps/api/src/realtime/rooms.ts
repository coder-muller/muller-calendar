import { MAX_STREAMS, MAX_STREAMS_PER_USER } from "./constants"
import type { Notification, RealtimeTopic } from "./message"

/** What an open stream is told; the route turns each into an SSE frame. */
export type RoomEvent =
  | {
      type: "change"
      topics: RealtimeTopic[]
      at: number
      origin: string | undefined
    }
  /** Notifications may have been missed: refetch everything. */
  | { type: "resync" }
  | { type: "revoked" }

export type RoomSubscriber = (event: RoomEvent) => void

type Entry = { userId: string; send: RoomSubscriber }

type Rooms = {
  /** spaceId -> the open streams of this process for that space */
  bySpace: Map<string, Set<Entry>>
  /** userId -> how many streams of this process they hold */
  byUser: Map<string, number>
  count: number
}

// On globalThis because `bun --hot` re-evaluates modules and would strand the
// streams held by the previous copy.
const globalRef = globalThis as typeof globalThis & {
  calendarRealtimeRooms?: Rooms
}

function rooms(): Rooms {
  globalRef.calendarRealtimeRooms ??= {
    bySpace: new Map(),
    byUser: new Map(),
    count: 0,
  }
  return globalRef.calendarRealtimeRooms
}

export function isAtCapacity() {
  return rooms().count >= MAX_STREAMS
}

/** Whether this person holds as many streams as one person may. */
export function isUserAtCapacity(userId: string) {
  return (rooms().byUser.get(userId) ?? 0) >= MAX_STREAMS_PER_USER
}

/**
 * Returns the single release function, or null when the process (or this
 * person) already holds as many streams as allowed. Releasing twice is harmless.
 */
export function subscribe(
  spaceId: string,
  userId: string,
  send: RoomSubscriber
): (() => void) | null {
  const state = rooms()
  if (state.count >= MAX_STREAMS || isUserAtCapacity(userId)) return null

  const entry: Entry = { userId, send }
  let room = state.bySpace.get(spaceId)
  if (!room) {
    room = new Set()
    state.bySpace.set(spaceId, room)
  }
  room.add(entry)
  state.count += 1
  state.byUser.set(userId, (state.byUser.get(userId) ?? 0) + 1)

  return () => {
    const current = state.bySpace.get(spaceId)
    if (!current?.delete(entry)) return
    state.count -= 1
    const held = (state.byUser.get(userId) ?? 1) - 1
    if (held <= 0) state.byUser.delete(userId)
    else state.byUser.set(userId, held)
    if (current.size === 0) state.bySpace.delete(spaceId)
  }
}

function deliver(
  entries: Iterable<Entry>,
  event: RoomEvent | ((entry: Entry) => RoomEvent)
) {
  // Copied: a subscriber that closes itself leaves the set while we iterate.
  for (const entry of Array.from(entries)) {
    try {
      entry.send(typeof event === "function" ? event(entry) : event)
    } catch {
      // A dead stream cleans itself up; one never blocks the others.
    }
  }
}

/** Routes one notification from Postgres to this process's streams. */
export function dispatch(notification: Notification, now = Date.now()) {
  if (notification.kind === "ping") return
  const room = rooms().bySpace.get(notification.spaceId)
  if (!room) return

  if (notification.kind === "change") {
    const { userId, actorId, origin } = notification
    deliver(
      userId === undefined
        ? room
        : [...room].filter((entry) => entry.userId === userId),
      (entry) => ({
        type: "change",
        topics: notification.topics,
        at: now,
        // Only the actor's own streams may learn (and skip) their origin.
        origin:
          actorId !== undefined && entry.userId === actorId
            ? origin
            : undefined,
      })
    )
    return
  }

  deliver(
    [...room].filter(
      (entry) =>
        notification.userId === undefined ||
        entry.userId === notification.userId
    ),
    { type: "revoked" }
  )
}

/** The LISTEN dropped and came back: whatever was said meanwhile is lost. */
export function resyncAll() {
  for (const room of rooms().bySpace.values()) deliver(room, { type: "resync" })
}
