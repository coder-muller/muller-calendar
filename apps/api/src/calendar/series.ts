import { outlastsRepeat } from "./shared"
import {
  countBefore,
  dayBefore,
  isValidTimeZone,
  sameRule,
  seriesEndsAt,
  type RecurrenceRule,
  type SeriesInput,
} from "./recurrence"

/**
 * Pure helpers for recurring series: scope planning, exception bookkeeping
 * and the pieces of the wire format. The writes live in `series-db.ts`.
 */

export const SERIES_SCOPES = ["this", "following", "all"] as const
export type SeriesScope = (typeof SERIES_SCOPES)[number]

/** Same supported years as `time.ts`: 0001-01-01 up to 10000-01-01 (exclusive). */
const MIN_INSTANT_MS = -62_135_596_800_000
const MAX_END_MS = 253_402_300_800_000

/** The stored fields a series is expanded from (a master row has them). */
export type SeriesFields = {
  allDay: boolean
  startsAt: Date
  endsAt: Date
  timeZone: string | null
}

/** How long each occurrence lasts. */
export function occurrenceDuration(row: { startsAt: Date; endsAt: Date }) {
  return row.endsAt.getTime() - row.startsAt.getTime()
}

export function seriesInputOf(
  row: SeriesFields & { recurrence: RecurrenceRule }
): SeriesInput {
  return {
    rule: row.recurrence,
    start: row.startsAt,
    end: row.endsAt,
    allDay: row.allDay,
    timeZone: row.timeZone,
  }
}

// ---------------------------------------------------------------------------
// Wire format
// ---------------------------------------------------------------------------

export type SeriesDto = {
  id: string
  rule: RecurrenceRule
  timeZone: string | null
  /** ISO instant of the original start: the token sent back on PUT/DELETE. */
  occurrence: string
  isFirst: boolean
  isOverride: boolean
}

/** UI key of one occurrence, generated or overridden. */
export function occurrenceKey(seriesId: string, occurrence: Date) {
  return `${seriesId}~${occurrence.getTime()}`
}

export function seriesDto(
  master: {
    id: string
    recurrence: RecurrenceRule
    timeZone: string | null
    startsAt: Date
  },
  occurrence: Date,
  isOverride: boolean
): SeriesDto {
  return {
    id: master.id,
    rule: master.recurrence,
    timeZone: master.timeZone,
    occurrence: occurrence.toISOString(),
    isFirst: occurrence.getTime() === master.startsAt.getTime(),
    isOverride,
  }
}

// ---------------------------------------------------------------------------
// Rule and zone of a body
// ---------------------------------------------------------------------------

export type SeriesColumns = {
  recurrence: RecurrenceRule | null
  timeZone: string | null
  recurrenceEndsAt: Date | null
}

export type SeriesColumnsError = "INVALID_TIME_ZONE" | "DURATION_TOO_LONG"

/** Message of each way a series can be refused. */
export const SERIES_COLUMNS_MESSAGES: Record<SeriesColumnsError, string> = {
  INVALID_TIME_ZONE: "A timed series needs a time zone",
  DURATION_TOO_LONG: "An event must be shorter than how often it repeats",
}

/**
 * The recurrence columns to store for an event: only timed series keep a
 * zone (all-day dates are floating), it must name a real IANA zone, and one
 * occurrence must be no longer than the gap to the next. `previous` is what an
 * update starts from: a series saved before that last rule keeps being
 * editable while its rule and duration stay as they are.
 */
export function resolveSeriesColumns(
  event: { allDay: boolean; startsAt: Date; endsAt: Date },
  rule: RecurrenceRule | null,
  timeZone: string | null | undefined,
  previous?: { rule: RecurrenceRule | null; durationMs: number } | null
): ({ ok: true } & SeriesColumns) | { ok: false; reason: SeriesColumnsError } {
  if (rule === null) {
    return {
      ok: true,
      recurrence: null,
      timeZone: null,
      recurrenceEndsAt: null,
    }
  }
  const durationMs = event.endsAt.getTime() - event.startsAt.getTime()
  const unchanged =
    previous != null &&
    previous.durationMs === durationMs &&
    sameRule(previous.rule, rule)
  if (!unchanged && outlastsRepeat(rule, durationMs)) {
    return { ok: false, reason: "DURATION_TOO_LONG" }
  }
  let zone: string | null = null
  if (!event.allDay) {
    if (!timeZone || !isValidTimeZone(timeZone)) {
      return { ok: false, reason: "INVALID_TIME_ZONE" }
    }
    zone = timeZone
  }
  return {
    ok: true,
    recurrence: rule,
    timeZone: zone,
    recurrenceEndsAt: seriesEndsAt({
      rule,
      start: event.startsAt,
      end: event.endsAt,
      allDay: event.allDay,
      timeZone: zone,
    }),
  }
}

// ---------------------------------------------------------------------------
// Scope planning
// ---------------------------------------------------------------------------

/**
 * How a scope is carried out: "following" on the first occurrence is the
 * whole series, and anything later splits it in two.
 */
export function planScope(
  scope: SeriesScope,
  isFirst: boolean
): "this" | "all" | "split" {
  if (scope === "this") return "this"
  if (scope === "all" || isFirst) return "all"
  return "split"
}

/** The old series' rule ended the day before `occurrence`. */
export function truncatedRule(
  series: SeriesInput,
  occurrence: Date
): RecurrenceRule {
  const { rule } = series
  if (rule.ends.kind === "count") {
    return {
      ...rule,
      ends: { kind: "count", count: countBefore(series, occurrence) },
    }
  }
  return {
    ...rule,
    ends: { kind: "until", date: dayBefore(series, occurrence) },
  }
}

/**
 * The rule of the series that starts at `occurrence` and keeps the same
 * grid: a count rule only has what is left of it.
 */
export function remainingRule(
  series: SeriesInput,
  occurrence: Date
): RecurrenceRule {
  const { rule } = series
  if (rule.ends.kind !== "count") return rule
  return {
    ...rule,
    ends: {
      kind: "count",
      count: Math.max(1, rule.ends.count - countBefore(series, occurrence)),
    },
  }
}

export type Schedule = SeriesFields & { rule: RecurrenceRule | null }

/**
 * Whether two schedules produce the same occurrences (same instants and
 * durations), so exceptions made against one still fit the other.
 */
export function sameSchedule(a: Schedule, b: Schedule) {
  return (
    a.allDay === b.allDay &&
    a.startsAt.getTime() === b.startsAt.getTime() &&
    a.endsAt.getTime() === b.endsAt.getTime() &&
    (a.allDay || a.timeZone === b.timeZone) &&
    sameRule(a.rule, b.rule)
  )
}

// ---------------------------------------------------------------------------
// Moving a whole series
// ---------------------------------------------------------------------------

/** Wall clock of an instant in `timeZone` read as UTC; UTC itself when null. */
function wallClockOf(instant: number, timeZone: string | null) {
  if (timeZone === null) return instant
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(instant)
  const field = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value)
  const date = new Date(0)
  date.setUTCFullYear(field("year"), field("month") - 1, field("day"))
  date.setUTCHours(field("hour") % 24, field("minute"), field("second"), 0)
  // Sub-second digits are not part of the wall clock above.
  return date.getTime() + (((instant % 1000) + 1000) % 1000)
}

/** The instant a wall clock (read as UTC) shows in `timeZone`. */
function instantOfWallClock(wallClock: number, timeZone: string | null) {
  if (timeZone === null) return wallClock
  const guess = wallClock - (wallClockOf(wallClock, timeZone) - wallClock)
  return wallClock - (wallClockOf(guess, timeZone) - guess)
}

/**
 * Where the first occurrence goes when `occurrence` of the series moves to
 * `next`: the master keeps its distance (in local wall-clock time, so DST
 * between them does not skew the time of day) from the moved occurrence.
 * Null when that lands outside the supported years.
 */
export function movedStart(input: {
  master: SeriesFields
  occurrence: Date
  next: {
    allDay: boolean
    timeZone: string | null
    startsAt: Date
    endsAt: Date
  }
}): { startsAt: Date; endsAt: Date } | null {
  const { master, occurrence, next } = input
  const oldFrame = master.allDay ? null : master.timeZone
  const newFrame = next.allDay ? null : next.timeZone

  const distance =
    wallClockOf(occurrence.getTime(), oldFrame) -
    wallClockOf(master.startsAt.getTime(), oldFrame)
  const wallClock = wallClockOf(next.startsAt.getTime(), newFrame) - distance
  const start = instantOfWallClock(wallClock, newFrame)
  const end = start + (next.endsAt.getTime() - next.startsAt.getTime())

  if (Number.isNaN(start) || start < MIN_INSTANT_MS || end > MAX_END_MS) {
    return null
  }
  return { startsAt: new Date(start), endsAt: new Date(end) }
}

/** Fields an edit of the whole series passes down to its overrides. */
export type Content = {
  calendarId: string
  title: string
  description: string | null
  links: string[]
}

/** What differs between two contents (empty when nothing does). */
export function changedContent(before: Content, after: Content) {
  const changes: Partial<Content> = {}
  if (before.calendarId !== after.calendarId)
    changes.calendarId = after.calendarId
  if (before.title !== after.title) changes.title = after.title
  if (before.description !== after.description) {
    changes.description = after.description
  }
  if (
    before.links.length !== after.links.length ||
    before.links.some((link, index) => link !== after.links[index])
  ) {
    changes.links = after.links
  }
  return changes
}

// ---------------------------------------------------------------------------
// Exceptions (cancelled original starts)
// ---------------------------------------------------------------------------

export function hasExdate(exdates: readonly Date[], occurrence: Date) {
  return exdates.some((date) => date.getTime() === occurrence.getTime())
}

export function withExdate(exdates: readonly Date[], occurrence: Date) {
  return hasExdate(exdates, occurrence)
    ? [...exdates]
    : [...exdates, occurrence]
}

export function withoutExdate(exdates: readonly Date[], occurrence: Date) {
  return exdates.filter((date) => date.getTime() !== occurrence.getTime())
}

/** Exceptions before `occurrence`, and those at or after it. */
export function splitExdates(exdates: readonly Date[], occurrence: Date) {
  const before: Date[] = []
  const after: Date[] = []
  for (const date of exdates) {
    ;(date.getTime() < occurrence.getTime() ? before : after).push(date)
  }
  return { before, after }
}
