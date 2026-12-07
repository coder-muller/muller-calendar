import { z } from "zod"

import { normalizeWeekdays, type RecurrenceRule } from "./recurrence-rule"

/**
 * Recurring events, as a pure engine shared by the API and the web app.
 *
 * A series is stored as its first occurrence plus a rule. Everything here
 * works on LOCAL CALENDAR DAYS held as plain integers (days since
 * 1970-01-01), never on `Date` math in the machine's zone, so results do not
 * depend on where the code runs. Only two things touch instants: reading the
 * local wall clock of an instant, and turning a wall clock back into an
 * instant, both through `Intl.DateTimeFormat` for the series' IANA zone.
 */

export type {
  RecurrenceEnds,
  RecurrenceFreq,
  RecurrenceRule,
  Weekday,
} from "./recurrence-rule"
export { sameRule } from "./recurrence-rule"

export const MAXIMUM_RECURRENCE_INTERVAL = 99
export const MAXIMUM_RECURRENCE_COUNT = 730
export const MAXIMUM_EXDATES = 1000

const DAY_MS = 24 * 60 * 60 * 1000
const HOUR_MS = 60 * 60 * 1000
const MINUTE_MS = 60 * 1000

/** Same supported years as `time.ts`: 0001-01-01 up to 10000-01-01 (exclusive). */
const MIN_INSTANT_MS = -62_135_596_800_000
const MAX_END_MS = 253_402_300_800_000

/** Safety net: periods visited by one walk, however sparse the rule is. */
const MAX_STEPS = 100_000
const DEFAULT_LIMIT = 2000

// ---------------------------------------------------------------------------
// Civil calendar arithmetic (proleptic Gregorian, days since 1970-01-01)
// ---------------------------------------------------------------------------

function mod(value: number, divisor: number) {
  return ((value % divisor) + divisor) % divisor
}

/** Days since 1970-01-01 of a civil date (`month` is 1..12). */
function daysFromCivil(year: number, month: number, day: number) {
  const y = month <= 2 ? year - 1 : year
  const era = Math.floor(y / 400)
  const yearOfEra = y - era * 400
  const dayOfYear = Math.floor((153 * mod(month + 9, 12) + 2) / 5) + day - 1
  const dayOfEra =
    yearOfEra * 365 +
    Math.floor(yearOfEra / 4) -
    Math.floor(yearOfEra / 100) +
    dayOfYear
  return era * 146_097 + dayOfEra - 719_468
}

function civilFromDays(days: number) {
  const shifted = days + 719_468
  const era = Math.floor(shifted / 146_097)
  const dayOfEra = shifted - era * 146_097
  const yearOfEra = Math.floor(
    (dayOfEra -
      Math.floor(dayOfEra / 1460) +
      Math.floor(dayOfEra / 36_524) -
      Math.floor(dayOfEra / 146_096)) /
      365
  )
  const dayOfYear =
    dayOfEra -
    (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100))
  const monthIndex = Math.floor((5 * dayOfYear + 2) / 153) // March = 0
  const day = dayOfYear - Math.floor((153 * monthIndex + 2) / 5) + 1
  const month = monthIndex < 10 ? monthIndex + 3 : monthIndex - 9
  const year = yearOfEra + era * 400 + (month <= 2 ? 1 : 0)
  return { year, month, day }
}

function isLeapYear(year: number) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}

function daysInMonth(year: number, month: number) {
  if (month === 2) return isLeapYear(year) ? 29 : 28
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31
}

/** 0 = Sunday. 1970-01-01 was a Thursday. */
function weekdayOf(days: number) {
  return mod(days + 4, 7)
}

/** The last supported local day: 9999-12-31. */
const MAX_DAY = daysFromCivil(9999, 12, 31)

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/

function pad(value: number, width: number) {
  return String(value).padStart(width, "0")
}

function formatDay(days: number) {
  const { year, month, day } = civilFromDays(days)
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`
}

/** "YYYY-MM-DD" as a day number, or null when it is not a real day. */
function parseDay(value: string): number | null {
  const match = DATE_ONLY.exec(value)
  if (!match) return null
  const [year, month, day] = [match[1], match[2], match[3]].map(Number)
  if (year === undefined || month === undefined || day === undefined) {
    return null
  }
  if (year < 1 || month < 1 || month > 12 || day < 1) return null
  if (day > daysInMonth(year, month)) return null
  return daysFromCivil(year, month, day)
}

// ---------------------------------------------------------------------------
// Time zones
// ---------------------------------------------------------------------------

type ZoneInfo = {
  formatter: Intl.DateTimeFormat
  /** Exact offsets by instant, for the buckets that hold a transition. */
  offsets: Map<number, number>
  /** Offsets at bucket boundaries (multiples of `OFFSET_BUCKET_MS`). */
  boundaries: Map<number, number>
  /** The last bucket found constant: `[runFrom, runTo)` has offset `runOffset`. */
  runFrom: number
  runTo: number
  runOffset: number
}

const zones = new Map<string, ZoneInfo>()
const OFFSET_CACHE_SIZE = 5000
const BOUNDARY_CACHE_SIZE = 50_000
/**
 * The offset of a zone is piecewise constant and changes at most once in a
 * few hours (no zone has two transitions within one bucket), so when both
 * ends of an aligned bucket agree, every instant inside has that offset.
 * Boundaries are shared by every series of the zone and every request, so a
 * busy window costs a handful of `Intl` calls instead of one per occurrence.
 */
const OFFSET_BUCKET_MS = 6 * HOUR_MS

function zoneInfo(timeZone: string): ZoneInfo {
  let info = zones.get(timeZone)
  if (!info) {
    info = {
      formatter: new Intl.DateTimeFormat("en-US", {
        timeZone,
        hourCycle: "h23",
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
        second: "numeric",
      }),
      offsets: new Map(),
      boundaries: new Map(),
      runFrom: 0,
      runTo: 0,
      runOffset: 0,
    }
    zones.set(timeZone, info)
  }
  return info
}

/** Whether `tz` is an IANA zone this runtime knows. */
export function isValidTimeZone(tz: string): boolean {
  if (typeof tz !== "string" || tz.length === 0 || tz.length > 64) return false
  try {
    zoneInfo(tz)
    return true
  } catch {
    return false
  }
}

/** The offset at `at` straight from `Intl` (already clamped to the supported years). */
function intlOffset(info: ZoneInfo, at: number): number {
  const fields = { year: 0, month: 0, day: 0, hour: 0, minute: 0, second: 0 }
  for (const part of info.formatter.formatToParts(at)) {
    switch (part.type) {
      case "year":
      case "month":
      case "day":
      case "hour":
      case "minute":
      case "second":
        fields[part.type] = Number(part.value)
        break
      default:
        break
    }
  }
  const wallClock =
    daysFromCivil(fields.year, fields.month, fields.day) * DAY_MS +
    (fields.hour % 24) * HOUR_MS +
    fields.minute * MINUTE_MS +
    fields.second * 1000
  return wallClock - Math.floor(at / 1000) * 1000
}

function clampInstant(instant: number) {
  // Intl formats BC years with an era; stay inside the supported years.
  return Math.min(Math.max(instant, MIN_INSTANT_MS), MAX_END_MS)
}

/** Uncached `offsetAt` (the reference the cached one must agree with). */
export function offsetAtExact(
  timeZone: string | null,
  instant: number
): number {
  if (timeZone === null) return 0
  return intlOffset(zoneInfo(timeZone), clampInstant(instant))
}

function boundaryOffset(info: ZoneInfo, boundary: number) {
  const cached = info.boundaries.get(boundary)
  if (cached !== undefined) return cached
  const offset = intlOffset(info, clampInstant(boundary))
  if (info.boundaries.size >= BOUNDARY_CACHE_SIZE) info.boundaries.clear()
  info.boundaries.set(boundary, offset)
  return offset
}

/** `offsetAt` for a zone already looked up. */
function offsetIn(info: ZoneInfo, instant: number): number {
  const at = clampInstant(instant)
  // Walks visit instants in order: most land in the bucket just used.
  if (at >= info.runFrom && at < info.runTo) return info.runOffset

  const low = Math.floor(at / OFFSET_BUCKET_MS) * OFFSET_BUCKET_MS
  const lowOffset = boundaryOffset(info, low)
  if (lowOffset === boundaryOffset(info, low + OFFSET_BUCKET_MS)) {
    info.runFrom = low
    info.runTo = low + OFFSET_BUCKET_MS
    info.runOffset = lowOffset
    return lowOffset
  }

  // A transition falls in this bucket: ask `Intl` for the exact instant.
  const cached = info.offsets.get(at)
  if (cached !== undefined) return cached
  const offset = intlOffset(info, at)
  if (info.offsets.size >= OFFSET_CACHE_SIZE) info.offsets.clear()
  info.offsets.set(at, offset)
  return offset
}

/**
 * Milliseconds to add to an instant to get its wall clock read as UTC
 * (so +3h for a zone three hours ahead). `null` is the floating zone.
 */
export function offsetAt(timeZone: string | null, instant: number): number {
  if (timeZone === null) return 0
  return offsetIn(zoneInfo(timeZone), instant)
}

/**
 * The instant of a wall clock (given as if it were UTC). Inside a DST gap
 * the clock jumps forward by the gap; inside an overlap the earlier of the
 * two instants wins.
 */
export function wallClockToInstant(timeZone: string | null, wallClock: number) {
  if (timeZone === null) return wallClock
  return wallClockIn(zoneInfo(timeZone), wallClock)
}

function wallClockIn(info: ZoneInfo, wallClock: number) {
  // The offsets a day either side bracket any transition near the clock.
  const before = offsetIn(info, wallClock - DAY_MS)
  const after = offsetIn(info, wallClock + DAY_MS)
  if (before === after) return wallClock - before

  const early = wallClock - before
  const late = wallClock - after
  const earlyValid = offsetIn(info, early) === before
  const lateValid = offsetIn(info, late) === after
  if (earlyValid && lateValid) return Math.min(early, late) // overlap
  if (earlyValid) return early
  if (lateValid) return late
  return early // gap: the pre-transition offset lands after it
}

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------

const weekdaySchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.literal(6),
])

const endsSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("never") }),
  z.strictObject({
    kind: z.literal("until"),
    date: z.string().refine((value) => parseDay(value) !== null, {
      message: "Expected a real day as YYYY-MM-DD",
    }),
  }),
  z.strictObject({
    kind: z.literal("count"),
    count: z.number().int().min(1).max(MAXIMUM_RECURRENCE_COUNT),
  }),
])

const monthlySchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("day") }),
  z.strictObject({
    kind: z.literal("weekday"),
    nth: z.union([
      z.literal(1),
      z.literal(2),
      z.literal(3),
      z.literal(4),
      z.literal(-1),
    ]),
  }),
])

/** Strict; byWeekday is deduped and sorted, and only fits weekly rules. */
export const recurrenceRuleSchema: z.ZodType<RecurrenceRule> = z
  .strictObject({
    freq: z.enum(["daily", "weekly", "monthly", "yearly"]),
    interval: z.number().int().min(1).max(MAXIMUM_RECURRENCE_INTERVAL),
    byWeekday: z.array(weekdaySchema).min(1).max(7).optional(),
    monthly: monthlySchema.optional(),
    ends: endsSchema,
  })
  .superRefine((rule, context) => {
    if (rule.byWeekday !== undefined && rule.freq !== "weekly") {
      context.addIssue({
        code: "custom",
        path: ["byWeekday"],
        message: "byWeekday only applies to weekly rules",
      })
    }
    if (rule.monthly !== undefined && rule.freq !== "monthly") {
      context.addIssue({
        code: "custom",
        path: ["monthly"],
        message: "monthly only applies to monthly rules",
      })
    }
  })
  .transform((rule): RecurrenceRule => {
    const normalized: RecurrenceRule = {
      freq: rule.freq,
      interval: rule.interval,
      ends: rule.ends,
    }
    if (rule.byWeekday) normalized.byWeekday = normalizeWeekdays(rule.byWeekday)
    if (rule.monthly) normalized.monthly = rule.monthly
    return normalized
  })

// ---------------------------------------------------------------------------
// Series
// ---------------------------------------------------------------------------

export type SeriesInput = {
  rule: RecurrenceRule
  /** the series' first occurrence (stored startsAt/endsAt) */
  start: Date
  end: Date
  allDay: boolean // all-day: dates are UTC midnights ("floating"), tz ignored
  timeZone: string | null // IANA, required for timed series; wall-clock time is kept across DST
}

export type Occurrence = {
  start: Date
  end: Date
  /** original start, the occurrence's identity */
  occurrence: Date
  /** zero-based position in the series, exceptions included */
  index: number
}

/**
 * A series prepared for walking. A series is cut into PERIODS (a day, a
 * week, a month, a year, `interval` apart); each period holds zero or more
 * local days, ascending. Period 0 always starts with the series start.
 */
type Plan = {
  durationMs: number
  /** Last allowed local day, or null. Never applies to the first occurrence. */
  untilDay: number | null
  count: number | null
  localDayOf(instant: number): number
  instantOf(day: number): number
  /** First local day the period could hold. */
  periodAnchor(period: number): number
  periodDates(period: number): number[]
  /** Index of the period that contains (or, if between, precedes) `day`. */
  periodOf(day: number): number
  /** Occurrences in all periods before `period`. */
  indexBefore(period: number): number
}

function createPlan(series: SeriesInput): Plan {
  const { rule } = series
  const startMs = series.start.getTime()
  const durationMs = series.end.getTime() - startMs
  if (!series.allDay && series.timeZone === null) {
    throw new Error("A timed series needs a timeZone")
  }
  const timeZone = series.allDay ? null : series.timeZone

  const zone = timeZone === null ? null : zoneInfo(timeZone)
  const localDayOf = (instant: number) =>
    Math.floor((instant + (zone ? offsetIn(zone, instant) : 0)) / DAY_MS)

  const startDay = localDayOf(startMs)
  // Time of day on the start's local clock, kept by every occurrence.
  const timeOfDay =
    startMs + (zone ? offsetIn(zone, startMs) : 0) - startDay * DAY_MS
  const start = civilFromDays(startDay)
  const startWeekday = weekdayOf(startDay)
  const startMonth = start.year * 12 + start.month - 1
  const weekStart = startDay - startWeekday // weeks begin on Sunday
  const weekdays: number[] = rule.byWeekday
    ? normalizeWeekdays(rule.byWeekday)
    : [startWeekday]
  const interval = rule.interval

  const monthOf = (period: number) => {
    const months = startMonth + period * interval
    return { year: Math.floor(months / 12), month: mod(months, 12) + 1 }
  }

  /** Dates of one period before the "start is first" rule is applied. */
  const rawDates = (period: number): number[] => {
    switch (rule.freq) {
      case "daily":
        return [startDay + period * interval]
      case "weekly": {
        const base = weekStart + 7 * interval * period
        return weekdays.map((weekday) => base + weekday)
      }
      case "monthly": {
        const { year, month } = monthOf(period)
        if (rule.monthly?.kind === "weekday") {
          return [nthWeekday(year, month, startWeekday, rule.monthly.nth)]
        }
        return start.day > daysInMonth(year, month)
          ? []
          : [daysFromCivil(year, month, start.day)]
      }
      default: {
        // yearly: Feb 29 only exists in leap years.
        const year = start.year + period * interval
        const missing =
          start.month === 2 && start.day === 29 && !isLeapYear(year)
        return missing ? [] : [daysFromCivil(year, start.month, start.day)]
      }
    }
  }

  const periodDates = (period: number) => {
    const dates = rawDates(period)
    if (period > 0) return dates
    // The start is the first occurrence even when the rule would not pick it.
    return [startDay, ...dates.filter((day) => day > startDay)]
  }

  return {
    durationMs,
    untilDay: rule.ends.kind === "until" ? parseDay(rule.ends.date) : null,
    count: rule.ends.kind === "count" ? rule.ends.count : null,
    localDayOf,
    instantOf: (day) =>
      day === startDay
        ? startMs
        : zone
          ? wallClockIn(zone, day * DAY_MS + timeOfDay)
          : day * DAY_MS + timeOfDay,
    periodAnchor(period) {
      switch (rule.freq) {
        case "daily":
          return startDay + period * interval
        case "weekly":
          return weekStart + 7 * interval * period
        case "monthly": {
          const { year, month } = monthOf(period)
          return daysFromCivil(year, month, 1)
        }
        default: // yearly
          return daysFromCivil(start.year + period * interval, 1, 1)
      }
    },
    periodDates,
    periodOf(day) {
      switch (rule.freq) {
        case "daily":
          return Math.floor((day - startDay) / interval)
        case "weekly":
          return Math.floor(Math.floor((day - weekStart) / 7) / interval)
        case "monthly": {
          const civil = civilFromDays(day)
          const months = civil.year * 12 + civil.month - 1
          return Math.floor((months - startMonth) / interval)
        }
        default: // yearly
          return Math.floor((civilFromDays(day).year - start.year) / interval)
      }
    },
    indexBefore(period) {
      if (period <= 0) return 0
      // Closed forms where every period holds the same number of days;
      // monthly and yearly skip periods, so count them (integers only).
      if (rule.freq === "daily") return period
      if (rule.freq === "weekly") {
        return periodDates(0).length + (period - 1) * weekdays.length
      }
      let total = 0
      for (let k = 0; k < period; k++) total += periodDates(k).length
      return total
    },
  }
}

/** The `nth` (1..4, or -1 for last) `weekday` of a month, as a day number. */
function nthWeekday(year: number, month: number, weekday: number, nth: number) {
  if (nth === -1) {
    const last = daysFromCivil(year, month, daysInMonth(year, month))
    return last - mod(weekdayOf(last) - weekday, 7)
  }
  const first = daysFromCivil(year, month, 1)
  return first + mod(weekday - weekdayOf(first), 7) + 7 * (nth - 1)
}

type Step = { start: number; index: number }

/**
 * Walks occurrences in order from the start of `fromPeriod`, with their true
 * series index, until the rule ends. Callers fast-forward by choosing
 * `fromPeriod`, so a far-away window costs the same as a near one.
 */
function* walk(plan: Plan, fromPeriod: number): Generator<Step> {
  let index = plan.indexBefore(fromPeriod)
  for (let step = 0; step < MAX_STEPS; step++) {
    const period = fromPeriod + step
    if (plan.periodAnchor(period) > MAX_DAY) return
    for (const day of plan.periodDates(period)) {
      if (day > MAX_DAY) return
      if (plan.count !== null && index >= plan.count) return
      // `until` never removes the first occurrence.
      if (index > 0 && plan.untilDay !== null && day > plan.untilDay) return
      const start = plan.instantOf(day)
      // A zone that skipped this whole local day (Samoa, 2011-12-30) would
      // shift it onto the next one and repeat that instant. The day keeps
      // its index, so fast-forwarded walks still agree on numbering.
      if (index === 0 || plan.localDayOf(start) === day) yield { start, index }
      index++
    }
  }
}

/** Period to start walking from so nothing at or after `day` is missed. */
function periodFor(plan: Plan, day: number) {
  return Math.max(0, plan.periodOf(day))
}

/** Occurrences overlapping [from, to) in start order, at most `limit`, skipping `exclude` (original-start ms). */
export function expandSeries(
  series: SeriesInput,
  window: { from: Date; to: Date },
  options: {
    exclude?: ReadonlySet<number>
    limit?: number
    /**
     * Only occurrences starting before this instant (exclusive), though the
     * window still decides what overlaps: callers that already hold better
     * results than anything starting later stop the walk there.
     */
    startsBefore?: number
  } = {}
): Occurrence[] {
  const from = window.from.getTime()
  const to = window.to.getTime()
  const startLimit = Math.min(to, options.startsBefore ?? Infinity)
  const limit = options.limit ?? DEFAULT_LIMIT
  if (!(to > from) || limit <= 0) return []

  const plan = createPlan(series)
  // An occurrence overlaps when it ends after `from`, so none that starts
  // more than a duration before it counts. One day of margin covers zones.
  const firstDay = plan.localDayOf(from - plan.durationMs) - 1
  const result: Occurrence[] = []

  for (const step of walk(plan, periodFor(plan, firstDay))) {
    if (step.start >= startLimit) break
    const end = step.start + plan.durationMs
    if (end <= from || options.exclude?.has(step.start)) continue
    result.push({
      start: new Date(step.start),
      end: new Date(end),
      occurrence: new Date(step.start),
      index: step.index,
    })
    if (result.length >= limit) break
  }
  return result
}

/** Instant the last occurrence ends (exclusive), or null when the series never ends. Used for `recurrence_ends_at`. */
export function seriesEndsAt(series: SeriesInput): Date | null {
  const { ends } = series.rule
  if (ends.kind === "never") return null
  const plan = createPlan(series)

  // The first occurrence always exists, so it is the fallback.
  let lastStart = series.start.getTime()
  if (ends.kind === "count") {
    // At most MAXIMUM_RECURRENCE_COUNT steps: just walk it.
    for (const step of walk(plan, 0)) lastStart = step.start
  } else {
    // Look back from the period of the `until` day for the last date on or
    // before it (integers only; sparse rules may need a few periods).
    const untilDay = Math.min(plan.untilDay ?? MAX_DAY, MAX_DAY)
    let lastDay = plan.periodDates(0)[0] ?? 0
    for (
      let k = periodFor(plan, untilDay), steps = 0;
      k >= 0 && steps < MAX_STEPS;
      k--, steps++
    ) {
      const days = plan.periodDates(k).filter((day) => day <= untilDay)
      if (days.length > 0) {
        lastDay = days[days.length - 1] ?? lastDay
        break
      }
    }
    lastStart = plan.instantOf(lastDay)
  }
  return new Date(lastStart + plan.durationMs)
}

/** Whether `occurrence` (original start) is a real occurrence of the series. */
export function isOccurrence(series: SeriesInput, occurrence: Date): boolean {
  const target = occurrence.getTime()
  if (Number.isNaN(target)) return false
  const plan = createPlan(series)
  const fromPeriod = periodFor(plan, plan.localDayOf(target) - 1)
  for (const step of walk(plan, fromPeriod)) {
    if (step.start === target) return true
    if (step.start > target) return false
  }
  return false
}

/** Number of occurrences whose original start is strictly before `occurrence` (for splitting count rules). */
export function countBefore(series: SeriesInput, occurrence: Date): number {
  const target = occurrence.getTime()
  if (Number.isNaN(target)) return 0
  const plan = createPlan(series)
  // Past the end of the rule, periods hold nothing: do not count them.
  const day = Math.min(
    plan.localDayOf(target) - 1,
    plan.untilDay === null ? Infinity : plan.untilDay + 1
  )
  const fromPeriod = periodFor(plan, day)
  let before = Math.min(plan.indexBefore(fromPeriod), plan.count ?? Infinity)
  for (const step of walk(plan, fromPeriod)) {
    if (step.start >= target) break
    before = step.index + 1
  }
  return before
}

/** The local calendar day ("YYYY-MM-DD") before `occurrence` in the series' zone (UTC for all-day): the `until` when truncating a series there. */
export function dayBefore(series: SeriesInput, occurrence: Date): string {
  const plan = createPlan(series)
  return formatDay(plan.localDayOf(occurrence.getTime()) - 1)
}
