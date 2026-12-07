import type { RecurrenceRule } from "../recurrence"

/**
 * Importing a Google Calendar export (.ics, one file per Google calendar).
 * The API parses the text (`parseIcs` in `./ical.ts`), maps every VEVENT to
 * the app's event model, and reports what it could not bring. Shared with
 * the web app for the response types.
 */

/** Largest .ics text one request accepts (UTF-16 length of the string). */
export const MAXIMUM_IMPORT_ICS_CHARS = 10 * 1024 * 1024
/**
 * Largest request body for the import routes. The text travels as a JSON
 * string, so each char costs more than one byte: CRLF becomes `\r\n` (+2 per
 * line), quotes and backslashes are escaped, and non-ASCII is UTF-8 (2 bytes
 * for Latin/Cyrillic/Greek, 3 for CJK). 2.4x the chars covers accented and
 * Cyrillic files with room to spare; a file of almost only CJK text near the
 * char limit would still be refused with 413.
 */
export const MAXIMUM_IMPORT_BODY_BYTES = 24 * 1024 * 1024
/** Events (singles + series masters) one file may hold. */
export const MAXIMUM_IMPORT_EVENTS = 20_000
/** Skipped items listed one by one in a response; the rest are only counted. */
export const MAXIMUM_LISTED_SKIPS = 200

export const IMPORT_SKIP_REASONS = [
  /** RRULE the app's engine cannot express (BYSETPOS, several BYMONTHDAY, hourly, RDATE…). */
  "unsupported_recurrence",
  /** The mapped rule did not produce the same dates as the original one. */
  "recurrence_mismatch",
  /** Longer than MAXIMUM_EVENT_DAYS. */
  "too_long",
  /** Missing or unreadable start/end, or an unknown time zone. */
  "invalid_time",
  /** More cancelled occurrences than MAXIMUM_EXDATES. */
  "too_many_exdates",
] as const
export type ImportSkipReason = (typeof IMPORT_SKIP_REASONS)[number]

export type ImportSkipped = {
  title: string
  /** "YYYY-MM-DD" (all-day) or an ISO instant; null when unreadable. */
  start: string | null
  reason: ImportSkipReason
  /** Short technical hint, e.g. the RRULE text. */
  detail?: string
}

/** Things kept but changed to fit the app's limits; counts only. */
export type ImportAdjustments = {
  titleTruncated: number
  descriptionTruncated: number
  /** Links beyond MAXIMUM_EVENT_LINKS or not http(s). */
  linksDropped: number
  /** Timed events with no duration, given the minimum one. */
  durationExtended: number
}

/** One edited occurrence of a series (RECURRENCE-ID). */
export type ImportOverride = {
  key: string
  originalStart: Date
  title: string
  description: string | null
  allDay: boolean
  startsAt: Date
  endsAt: Date
  links: string[]
}

/** A single event or a series master, ready to insert. */
export type ImportEvent = {
  /** Dedupe key stored in `events.import_key`: the iCal UID (+ RECURRENCE-ID for a lone override). */
  key: string
  title: string
  description: string | null
  allDay: boolean
  startsAt: Date
  endsAt: Date
  links: string[]
  recurrence: RecurrenceRule | null
  /** IANA zone, set exactly for timed series. */
  timeZone: string | null
  exdates: Date[]
  overrides: ImportOverride[]
}

export type ParsedCalendar = {
  /** X-WR-CALNAME */
  name: string | null
  /** X-WR-TIMEZONE */
  timeZone: string | null
  events: ImportEvent[]
  skipped: ImportSkipped[]
  /** Cancelled single events and cancelled occurrences with no series: not losses, only counted. */
  cancelled: number
  adjustments: ImportAdjustments
}

export type ParseIcsResult =
  | { ok: true; calendar: ParsedCalendar }
  | { ok: false; reason: "INVALID_ICS" | "TOO_MANY_EVENTS" }

/** Response of POST /api/spaces/imports/ics (dry run and commit). */
export type ImportReport = {
  calendarName: string | null
  /** Events that can be imported: singles + series (a series counts once), skipped ones excluded. */
  total: number
  /** Would be (dry run) or were (commit) created in the destination. */
  created: number
  /** Already in the destination (same import key), left untouched. */
  alreadyImported: number
  skipped: ImportSkipped[]
  skippedCount: number
  cancelled: number
  adjustments: ImportAdjustments
  /** First and last day with events, "YYYY-MM-DD", or null when empty. */
  range: { first: string; last: string } | null
  /** Writable calendars that already hold events from this file, most first. */
  existingCalendars: Array<{ calendarId: string; count: number }>
  /** Commit only: where the events went (the new calendar's id when one was created). */
  calendarId: string | null
}
