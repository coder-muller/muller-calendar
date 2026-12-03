import type { CalendarColor, CalendarVisibility } from "api/calendar-shared"

type CalendarKind = "standard" | "holidays"

/** `GET /api/spaces/calendars` items. */
export type Calendar = {
  id: string
  name: string
  color: CalendarColor
  visibility: CalendarVisibility
  /**
   * "holidays" is the space's generated Brazilian-holidays calendar: shared,
   * read-only, never a place to put an event.
   */
  kind: CalendarKind
  /** I created it (shared) or own it (private). */
  isMine: boolean
  /** My own choice, kept on the server. */
  hidden: boolean
  canEdit: boolean
  canDelete: boolean
}

/** An event as the API sends it. */
export type WireEvent = {
  id: string
  calendarId: string
  title: string
  description: string | null
  allDay: boolean
  links: string[]
  /** ISO instant, or "YYYY-MM-DD" for all-day events. */
  start: string
  /** ISO instant (exclusive), or the LAST day "YYYY-MM-DD" (inclusive). */
  end: string
  createdBy: { id: string; name: string } | null
  canEdit: boolean
  canDelete: boolean
}

/**
 * An event for the screens. All-day: `start` is local midnight of the first
 * day and `end` local midnight of the day AFTER the last (exclusive). Timed
 * events are plain instants.
 */
export type CalendarEvent = {
  id: string
  calendarId: string
  title: string
  description: string | null
  allDay: boolean
  links: string[]
  start: Date
  end: Date
  createdBy: { id: string; name: string } | null
  canEdit: boolean
  canDelete: boolean
}

/** What the event form submits; same time convention as `CalendarEvent`. */
export type EventInput = {
  calendarId: string
  title: string
  description: string
  allDay: boolean
  links: string[]
  start: Date
  end: Date
}

export type VisibleEvent = CalendarEvent & { calendar: Calendar }

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/

/** "YYYY-MM-DD" as LOCAL midnight, shifted by `addDays`. */
function parseLocalDay(value: string, addDays = 0): Date {
  const match = DATE_ONLY.exec(value)
  const year = Number(match?.[1])
  const month = Number(match?.[2])
  const day = Number(match?.[3])
  return new Date(year, month - 1, day + addDays)
}

/** The LOCAL calendar day of `date` (shifted by `addDays`) as "YYYY-MM-DD". */
function formatLocalDay(date: Date, addDays = 0): string {
  const shifted = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + addDays
  )
  const year = String(shifted.getFullYear()).padStart(4, "0")
  const month = String(shifted.getMonth() + 1).padStart(2, "0")
  const day = String(shifted.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

export function parseEvent(wire: WireEvent): CalendarEvent {
  const { start, end, ...rest } = wire
  return wire.allDay
    ? { ...rest, start: parseLocalDay(start), end: parseLocalDay(end, 1) }
    : { ...rest, start: new Date(start), end: new Date(end) }
}

/** The request body: all-day dates inclusive, timed ISO instants. */
export function serializeEventInput(input: EventInput) {
  const { start, end, ...rest } = input
  return input.allDay
    ? { ...rest, start: formatLocalDay(start), end: formatLocalDay(end, -1) }
    : { ...rest, start: start.toISOString(), end: end.toISOString() }
}
