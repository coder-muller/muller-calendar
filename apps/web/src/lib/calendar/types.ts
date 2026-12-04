import type { RecurrenceRule } from "api/calendar-recurrence"
import type {
  CalendarAccessLevel,
  CalendarColor,
  CalendarVisibility,
} from "api/calendar-shared"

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
  /** What I may do with its events: "read" cannot create, move or edit any. */
  access: CalendarAccessLevel
}

/** Which occurrences of a series an edit or a delete reaches. */
export type SeriesScope = "this" | "following" | "all"

/** The series of an occurrence, as the API sends it. */
type WireSeries = {
  id: string
  rule: RecurrenceRule
  timeZone: string | null
  /** ISO instant of the original start: the token sent back on edits. */
  occurrence: string
  isFirst: boolean
  isOverride: boolean
}

/** The series an occurrence belongs to, for the screens. */
type EventSeries = Omit<WireSeries, "occurrence"> & {
  /** The occurrence's original start: its identity within the series. */
  occurrence: Date
}

/** When an event happens, as the API sends it. */
export type WireTimes = {
  allDay: boolean
  /** ISO instant, or "YYYY-MM-DD" for all-day events. */
  start: string
  /** ISO instant (exclusive), or the LAST day "YYYY-MM-DD" (inclusive). */
  end: string
}

/** An event as the API sends it. */
export type WireEvent = {
  /** Unique per occurrence: the key for the screens and the cache. */
  id: string
  /** What edits and deletes address: the event, or the series' own id. */
  eventId: string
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
  series: WireSeries | null
}

/**
 * An event for the screens. All-day: `start` is local midnight of the first
 * day and `end` local midnight of the day AFTER the last (exclusive). Timed
 * events are plain instants.
 */
export type CalendarEvent = {
  /** Unique per occurrence; use it to key and to find the event in the cache. */
  id: string
  /** What the API addresses: the event, or its series for any occurrence. */
  eventId: string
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
  series: EventSeries | null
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
  /** `null`: a single event (on an edit of a series, collapses it). */
  recurrence: RecurrenceRule | null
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

/**
 * `WireTimes` in the convention of the screens (see `CalendarEvent`): an
 * all-day span starts at local midnight and ends at local midnight of the
 * day AFTER its last day.
 */
export function parseTimes(wire: WireTimes): { start: Date; end: Date } {
  return wire.allDay
    ? { start: parseLocalDay(wire.start), end: parseLocalDay(wire.end, 1) }
    : { start: new Date(wire.start), end: new Date(wire.end) }
}

export function parseEvent(wire: WireEvent): CalendarEvent {
  const { start: _start, end: _end, series, ...rest } = wire
  const parsed = series
    ? { ...series, occurrence: new Date(series.occurrence) }
    : null
  return { ...rest, series: parsed, ...parseTimes(wire) }
}

/** Everything needed to create the event again, or to put it back as it was. */
export function toEventInput(event: CalendarEvent): EventInput {
  return {
    calendarId: event.calendarId,
    title: event.title,
    description: event.description ?? "",
    allDay: event.allDay,
    links: event.links,
    start: event.start,
    end: event.end,
    recurrence: event.series?.rule ?? null,
  }
}

/**
 * The request body: all-day dates inclusive, timed ISO instants. A timed
 * series also sends the zone whose wall clock its occurrences keep.
 */
export function serializeEventInput(input: EventInput) {
  const { start, end, ...rest } = input
  const timeZone =
    input.recurrence && !input.allDay
      ? Intl.DateTimeFormat().resolvedOptions().timeZone
      : undefined
  return input.allDay
    ? {
        ...rest,
        timeZone,
        start: formatLocalDay(start),
        end: formatLocalDay(end, -1),
      }
    : {
        ...rest,
        timeZone,
        start: start.toISOString(),
        end: end.toISOString(),
      }
}
