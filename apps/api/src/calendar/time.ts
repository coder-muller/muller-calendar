import { z } from "zod"

import { DAY_MS, MAXIMUM_EVENT_DAYS } from "./shared"

/** 0001-01-01T00:00:00Z: the earliest instant an event or query may use. */
export const MIN_INSTANT_MS = -62_135_596_800_000
/** 9999-12-31T23:59:59.999Z: the latest start. */
const MAX_INSTANT_MS = 253_402_300_799_999
/**
 * 10000-01-01T00:00:00Z: ends are exclusive, so an event (or an all-day event
 * on 9999-12-31) may end exactly here.
 */
export const MAX_END_MS = MAX_INSTANT_MS + 1

export function clampInstant(ms: number) {
  return Math.min(Math.max(ms, MIN_INSTANT_MS), MAX_END_MS)
}
const ISO_INSTANT = z.iso.datetime({ offset: true })
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/

/**
 * "YYYY-MM-DD" as UTC midnight, or null when it is not a real calendar day
 * (the round trip rejects "2026-02-30", which `Date.UTC` would roll over).
 */
export function parseDateOnly(value: string): Date | null {
  const match = DATE_ONLY.exec(value)
  if (!match) return null
  const [year, month, day] = [match[1], match[2], match[3]].map(Number)
  if (year === undefined || month === undefined || day === undefined) {
    return null
  }
  const date = new Date(Date.UTC(year, month - 1, day))
  // `Date.UTC` maps years 0..99 to 1900..1999.
  date.setUTCFullYear(year)
  return formatDateOnly(date) === value ? date : null
}

/** The UTC calendar day of an instant, as "YYYY-MM-DD". */
export function formatDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10)
}

export type EventTimesInput = { allDay: boolean; start: string; end: string }

export type StoredTimes = { startsAt: Date; endsAt: Date }

export type EventTimesResult =
  | ({ ok: true } & StoredTimes)
  | { ok: false; reason: "INVALID_TIME" | "EVENT_TOO_LONG" }

/**
 * What the client sent, as the instants to store. Timed events are ISO
 * instants with the end exclusive. All-day events are dates with the end the
 * last day INCLUSIVE: stored as UTC midnight of the first day up to UTC
 * midnight of the day after the last, so both kinds share one overlap query.
 */
export function resolveEventTimes(input: EventTimesInput): EventTimesResult {
  let startsAt: Date | null
  let endsAt: Date | null

  if (input.allDay) {
    startsAt = parseDateOnly(input.start)
    const lastDay = parseDateOnly(input.end)
    endsAt = lastDay && new Date(lastDay.getTime() + DAY_MS)
  } else {
    // Strict ISO only: `new Date` alone would read "1" as a year 2001 date.
    const valid =
      ISO_INSTANT.safeParse(input.start).success &&
      ISO_INSTANT.safeParse(input.end).success
    startsAt = valid ? new Date(input.start) : null
    endsAt = valid ? new Date(input.end) : null
  }

  if (
    !startsAt ||
    !endsAt ||
    Number.isNaN(startsAt.getTime()) ||
    Number.isNaN(endsAt.getTime()) ||
    endsAt.getTime() <= startsAt.getTime() ||
    // Years outside 0001..9999 (a "+01:00" offset can pull 0001 into 0000).
    startsAt.getTime() < MIN_INSTANT_MS ||
    startsAt.getTime() > MAX_INSTANT_MS ||
    endsAt.getTime() > MAX_END_MS
  ) {
    return { ok: false, reason: "INVALID_TIME" }
  }

  if (endsAt.getTime() - startsAt.getTime() > MAXIMUM_EVENT_DAYS * DAY_MS) {
    return { ok: false, reason: "EVENT_TOO_LONG" }
  }

  return { ok: true, startsAt, endsAt }
}

/** The inverse of `resolveEventTimes`, for responses. */
export function serializeEventTimes(event: { allDay: boolean } & StoredTimes): {
  start: string
  end: string
} {
  if (event.allDay) {
    return {
      start: formatDateOnly(event.startsAt),
      end: formatDateOnly(new Date(event.endsAt.getTime() - DAY_MS)),
    }
  }
  return {
    start: event.startsAt.toISOString(),
    end: event.endsAt.toISOString(),
  }
}

/** `serializeEventTimes` for times held as ISO strings (history and audit). */
export function serializeIsoTimes(times: {
  allDay: boolean
  startsAt: string
  endsAt: string
}) {
  return {
    allDay: times.allDay,
    ...serializeEventTimes({
      allDay: times.allDay,
      startsAt: new Date(times.startsAt),
      endsAt: new Date(times.endsAt),
    }),
  }
}

/**
 * The window of stored rows that can overlap `from..to` on screen, padded by
 * a day each side: an all-day row is pinned to UTC midnights, which can sit a
 * day away from the viewer's local days. The client filters precisely. The
 * result is clamped to the supported years, so no out-of-range date ever
 * reaches the database.
 */
export function paddedRange(from: Date, to: Date): StoredTimes {
  return {
    startsAt: new Date(clampInstant(from.getTime() - DAY_MS)),
    endsAt: new Date(clampInstant(to.getTime() + DAY_MS)),
  }
}

/** Whether the requested window is valid and not wider than `maxDays`. */
export function checkRange(
  from: Date,
  to: Date,
  maxDays: number
): "OK" | "INVALID_RANGE" | "RANGE_TOO_LARGE" {
  const span = to.getTime() - from.getTime()
  if (Number.isNaN(span) || span <= 0) return "INVALID_RANGE"
  return span > maxDays * DAY_MS ? "RANGE_TOO_LARGE" : "OK"
}

/**
 * The UTC days `[firstDay, endDay)` (YYYY-MM-DD) that overlap a stored window,
 * for generating all-day items on read. A window ending mid-day still touches
 * that day, so the end day rounds up.
 */
export function utcDayWindow(range: StoredTimes): {
  firstDay: string
  endDay: string
} {
  const end = range.endsAt.getTime()
  const endDay = new Date(Math.ceil(end / DAY_MS) * DAY_MS)
  return {
    firstDay: formatDateOnly(range.startsAt),
    endDay: formatDateOnly(endDay),
  }
}
