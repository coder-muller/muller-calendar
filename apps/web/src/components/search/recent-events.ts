import { z } from "zod"

import { isHttpUrl } from "@/lib/calendar/links"
import type { CalendarEvent } from "@/lib/calendar/types"

/** How many opened results are kept. */
export const RECENTS_MAX = 4

/** Just what a row needs to render and to navigate; dates as ISO instants. */
export type RecentEvent = z.infer<typeof recentSchema>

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

const isoInstant = z
  .string()
  .refine((value) => !Number.isNaN(Date.parse(value)))

const recentSchema = z.object({
  id: z.string(),
  eventId: z.string(),
  calendarId: z.string(),
  title: z.string(),
  start: isoInstant,
  end: isoInstant,
  allDay: z.boolean(),
  // Storage can be edited by anything running on the page: only http(s) stays.
  links: z.array(z.string()).transform((links) => links.filter(isHttpUrl)),
})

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
        const result = recentSchema.safeParse(item)
        return result.success ? [result.data] : []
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
