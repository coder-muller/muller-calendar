import type { CalendarEvent } from "@/lib/calendar/types"

/** Deep equality for the JSON-like values of an event (rules, people). */
function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (a instanceof Date || b instanceof Date) {
    return a instanceof Date && b instanceof Date && a.getTime() === b.getTime()
  }
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false
  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((item, index) => sameValue(item, b[index]))
    )
  }
  const entriesA = Object.entries(a)
  const mapB = new Map(Object.entries(b))
  if (entriesA.length !== mapB.size) return false
  return entriesA.every(
    ([key, value]) => mapB.has(key) && sameValue(value, mapB.get(key))
  )
}

function isEventList(value: unknown): value is CalendarEvent[] {
  return Array.isArray(value)
}

/** Every field of two parsed events, Dates compared by instant. */
function sameEvent(a: CalendarEvent, b: CalendarEvent): boolean {
  return (
    a.id === b.id &&
    a.eventId === b.eventId &&
    a.calendarId === b.calendarId &&
    a.title === b.title &&
    a.description === b.description &&
    a.allDay === b.allDay &&
    a.canEdit === b.canEdit &&
    a.canDelete === b.canDelete &&
    a.start.getTime() === b.start.getTime() &&
    a.end.getTime() === b.end.getTime() &&
    sameValue(a.links, b.links) &&
    sameValue(a.createdBy, b.createdBy) &&
    sameValue(a.series, b.series)
  )
}

/**
 * `structuralSharing` for a list of events. TanStack's own sharing treats
 * Dates as opaque, so every refetch would hand every event over as a new
 * object even when nothing changed, and everything memoized on the list
 * (layout, grids) would redo its work. This keeps the previous object of each
 * unchanged event, and the previous array when no event changed at all.
 */
export function shareEvents(oldData: unknown, newData: unknown): unknown {
  if (!isEventList(oldData) || !isEventList(newData)) return newData

  const previous = new Map<string, CalendarEvent>()
  for (const event of oldData) previous.set(event.id, event)

  let reused = 0
  const shared = newData.map((event) => {
    const before = previous.get(event.id)
    if (before && sameEvent(before, event)) {
      reused += 1
      return before
    }
    return event
  })

  const unchanged =
    reused === shared.length &&
    shared.length === oldData.length &&
    shared.every((event, index) => event === oldData[index])
  return unchanged ? oldData : shared
}
