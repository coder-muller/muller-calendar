import { isHttpUrl } from "@/lib/calendar/links"
import type { CalendarEvent } from "@/lib/calendar/types"

/** How many opened results are kept. */
export const RECENTS_MAX = 4

/** Just what a row needs to render and to navigate; dates as ISO instants. */
export type RecentEvent = {
  id: string
  eventId: string
  calendarId: string
  title: string
  start: string
  end: string
  allDay: boolean
  links: string[]
}

type ClearableStorage = Pick<Storage, "length" | "key" | "removeItem">

type Store = Pick<Storage, "getItem" | "setItem">

/** Per account and space: another one never sees these. */
export function recentsKey(userId: string, spaceId: string) {
  return `${RECENTS_PREFIX}${userId}:${spaceId}`
}

const RECENTS_PREFIX = "calendar:search-recents:"

function browserStorage(): Store | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function isIsoInstant(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value))
}

/**
 * Checked by hand (no schema library: this runs in the app shell, which must
 * not load one). Unknown keys are dropped; a bad field costs the entry.
 */
function parseRecent(item: unknown): RecentEvent | null {
  if (typeof item !== "object" || item === null) return null
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- an object of unknown fields, each checked below
  const fields = item as Record<string, unknown>
  const { id, eventId, calendarId, title, start, end, allDay, links } = fields
  if (
    typeof id !== "string" ||
    typeof eventId !== "string" ||
    typeof calendarId !== "string" ||
    typeof title !== "string" ||
    !isIsoInstant(start) ||
    !isIsoInstant(end) ||
    typeof allDay !== "boolean" ||
    !Array.isArray(links) ||
    !links.every((link) => typeof link === "string")
  ) {
    return null
  }
  return {
    id,
    eventId,
    calendarId,
    title,
    start,
    end,
    allDay,
    // Storage can be edited by anything running on the page: only http(s) stays.
    links: links.filter(isHttpUrl),
  }
}

export function readRecents(
  userId: string,
  spaceId: string,
  storage: Store | null = browserStorage()
): RecentEvent[] {
  try {
    const raw = storage?.getItem(recentsKey(userId, spaceId))
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    // One bad entry does not cost the others.
    return parsed
      .flatMap((item) => {
        const result = parseRecent(item)
        return result ? [result] : []
      })
      .slice(0, RECENTS_MAX)
  } catch {
    return []
  }
}

export function toRecent(event: CalendarEvent): RecentEvent {
  return {
    id: event.id,
    eventId: event.eventId,
    calendarId: event.calendarId,
    title: event.title,
    start: event.start.toISOString(),
    end: event.end.toISOString(),
    allDay: event.allDay,
    links: event.links,
  }
}

/** Puts `event` first (once) and keeps the newest `RECENTS_MAX`. */
export function rememberRecent(
  userId: string,
  spaceId: string,
  event: RecentEvent,
  storage: Store | null = browserStorage()
): RecentEvent[] {
  const next = [
    event,
    ...readRecents(userId, spaceId, storage).filter(
      (recent) => recent.id !== event.id
    ),
  ].slice(0, RECENTS_MAX)
  try {
    storage?.setItem(recentsKey(userId, spaceId), JSON.stringify(next))
  } catch {
    // Private mode or a full disk: the list just is not kept.
  }
  return next
}

/** Replaces the stored list (refreshed snapshots, dropped ones pruned). */
export function writeRecents(
  userId: string,
  spaceId: string,
  recents: RecentEvent[],
  storage: Store | null = browserStorage()
) {
  try {
    storage?.setItem(recentsKey(userId, spaceId), JSON.stringify(recents))
  } catch {
    // Private mode or a full disk: the list just is not kept.
  }
}

/** What the calendar knows of a recent: its fresh copy, gone, or not loaded yet. */
export type RecentLookup =
  | { state: "found"; event: CalendarEvent }
  | { state: "missing" }
  | { state: "pending" }

export type ReconciledRecent = { recent: RecentEvent; event: CalendarEvent }

/**
 * A recent is a snapshot from the day it was opened; the event may have moved
 * calendar, been renamed or rescheduled since. Each one becomes the fresh copy
 * when the calendar holds it, goes away when the event is known to be gone
 * (deleted, or moved where I cannot see it) and stays as it was while the
 * lookup is still pending.
 */
export function reconcileRecents(
  recents: RecentEvent[],
  lookup: (recent: RecentEvent) => RecentLookup,
  // Lets the caller hand back the same object every time for a snapshot.
  snapshot: (recent: RecentEvent) => CalendarEvent = recentToEvent
): ReconciledRecent[] {
  return recents.flatMap((recent): ReconciledRecent[] => {
    const found = lookup(recent)
    if (found.state === "missing") return []
    if (found.state === "found") {
      return [{ recent: toRecent(found.event), event: found.event }]
    }
    return [{ recent, event: snapshot(recent) }]
  })
}

/**
 * What an opened recent stands for. Only used when the cached event cannot be
 * found: the fields the row never stored are the most cautious ones (no one's
 * to edit).
 */
export function recentToEvent(recent: RecentEvent): CalendarEvent {
  return {
    id: recent.id,
    eventId: recent.eventId,
    calendarId: recent.calendarId,
    title: recent.title,
    description: null,
    allDay: recent.allDay,
    links: recent.links,
    start: new Date(recent.start),
    end: new Date(recent.end),
    createdBy: null,
    canEdit: false,
    canDelete: false,
    series: null,
  }
}

/** Forgets every account's and space's recents on this browser (sign-out). */
export function clearAllRecents(storage?: ClearableStorage) {
  try {
    storage ??= window.localStorage
    const keys: string[] = []
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index)
      if (key?.startsWith(RECENTS_PREFIX)) keys.push(key)
    }
    for (const key of keys) storage.removeItem(key)
  } catch {
    // Storage blocked: there is nothing this tab can clear.
  }
}
