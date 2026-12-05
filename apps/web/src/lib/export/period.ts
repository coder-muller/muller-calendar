import {
  addDays,
  addMonths,
  parseDateKey,
  startOfMonth,
  startOfWeek,
  toDateKey,
  visibleDays,
  type CalendarView,
} from "@/lib/calendar/dates"

import type { ExportPeriod, ExportPeriodPreset } from "./options"

const LOCALE = "pt-BR"
const MS_PER_DAY = 86_400_000

/** What the calendar shows (and today) when the export panel opens. */
export type PeriodContext = {
  today: Date
  view: CalendarView
  anchor: Date
  /** The phone's week shows three days. */
  compact: boolean
  /** Days ("days") or weeks ("weeks") of a period dragged in the mini month. */
  count?: number
}

function makePeriod(
  preset: ExportPeriodPreset,
  first: Date,
  last: Date
): ExportPeriod {
  return { preset, from: toDateKey(first), to: toDateKey(last) }
}

function utcDay(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
}

/** Whole days from `a` to `b`, by calendar date so a DST day is still one. */
function wholeDays(a: Date, b: Date): number {
  return Math.round((utcDay(b) - utcDay(a)) / MS_PER_DAY)
}

function lastDayOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0)
}

/** The days on screen; a month is the month itself, not its six-week grid. */
function viewPeriod(
  preset: ExportPeriodPreset,
  { view, anchor, compact, count }: PeriodContext
): ExportPeriod {
  if (view === "month") {
    const first = startOfMonth(anchor)
    return makePeriod(preset, first, lastDayOfMonth(first))
  }
  const days = visibleDays(view, anchor, { compact, count })
  const first = days[0] ?? anchor
  return makePeriod(preset, first, days[days.length - 1] ?? first)
}

/**
 * The days a preset stands for, as inclusive date keys. "custom" keeps the
 * typed days, and starts from the view when nothing was typed yet.
 */
export function resolvePeriod(
  preset: ExportPeriodPreset,
  ctx: PeriodContext,
  custom?: { from: string; to: string }
): ExportPeriod {
  const today = new Date(
    ctx.today.getFullYear(),
    ctx.today.getMonth(),
    ctx.today.getDate()
  )

  switch (preset) {
    case "view":
      return viewPeriod("view", ctx)
    case "today":
      return makePeriod(preset, today, today)
    case "tomorrow": {
      const tomorrow = addDays(today, 1)
      return makePeriod(preset, tomorrow, tomorrow)
    }
    case "this-week": {
      const first = startOfWeek(today)
      return makePeriod(preset, first, addDays(first, 6))
    }
    case "next-week": {
      const first = addDays(startOfWeek(today), 7)
      return makePeriod(preset, first, addDays(first, 6))
    }
    case "this-month": {
      const first = startOfMonth(today)
      return makePeriod(preset, first, lastDayOfMonth(first))
    }
    case "next-month": {
      const first = addMonths(startOfMonth(today), 1)
      return makePeriod(preset, first, lastDayOfMonth(first))
    }
    case "next-7":
      return makePeriod(preset, today, addDays(today, 6))
    case "next-30":
      return makePeriod(preset, today, addDays(today, 29))
    case "next-90":
      return makePeriod(preset, today, addDays(today, 89))
    case "this-year":
      return makePeriod(
        preset,
        new Date(today.getFullYear(), 0, 1),
        new Date(today.getFullYear(), 11, 31)
      )
    default:
      return custom
        ? { preset: "custom", from: custom.from, to: custom.to }
        : viewPeriod("custom", ctx)
  }
}

/** The day `from` plus one year (Feb 29 lands on Feb 28, like `addMonths`). */
function plusOneYear(from: Date): Date {
  return addMonths(from, 12)
}

/**
 * Whether two typed days make a usable period. At most one year: `to` must
 * come strictly before `from` plus a year, so 2026-03-01 reaches 2027-02-28.
 */
export function checkPeriod(
  from: string,
  to: string
): "ok" | "invalid" | "reversed" | "too-long" {
  const first = parseDateKey(from)
  const last = parseDateKey(to)
  if (!first || !last) {
    return "invalid"
  }
  if (toDateKey(last) < toDateKey(first)) {
    return "reversed"
  }
  return toDateKey(last) >= toDateKey(plusOneYear(first)) ? "too-long" : "ok"
}

/** The latest `to` that `checkPeriod` accepts for this `from`. */
export function lastAllowedDay(from: string): string {
  const first = parseDateKey(from)
  return first ? toDateKey(addDays(plusOneYear(first), -1)) : from
}

/** Local midnight of `from` up to (excluding) local midnight after `to`. */
export function periodBounds(value: ExportPeriod): { start: Date; end: Date } {
  const first = parseDateKey(value.from)
  const last = parseDateKey(value.to)
  if (!first || !last) {
    throw new RangeError(`Invalid period ${value.from}..${value.to}`)
  }
  return { start: first, end: addDays(last, 1) }
}

/** Days from `from` to `to`, both counted. Whole days, whatever the DST. */
export function periodDayCount(value: ExportPeriod): number {
  const { start, end } = periodBounds(value)
  return wholeDays(start, end)
}

type MonthStyle = "short" | "long"

function monthName(date: Date, style: MonthStyle): string {
  return new Intl.DateTimeFormat(LOCALE, { month: style }).format(date)
}

function describeWith(value: ExportPeriod, style: MonthStyle): string {
  const { start, end } = periodBounds(value)
  const last = addDays(end, -1)
  const single = value.from === value.to
  const sameYear = start.getFullYear() === last.getFullYear()
  const sameMonth = sameYear && start.getMonth() === last.getMonth()

  const month = (date: Date) => `${date.getDate()} de ${monthName(date, style)}`
  const full = (date: Date) => `${month(date)} de ${date.getFullYear()}`

  if (single) {
    return full(start)
  }
  if (sameMonth) {
    return `${start.getDate()} a ${full(last)}`
  }
  if (sameYear) {
    return `${month(start)} a ${full(last)}`
  }
  return `${full(start)} a ${full(last)}`
}

/** "1 a 31 de dez. de 2026": compact, for the panel. */
export function describePeriod(value: ExportPeriod): string {
  return describeWith(value, "short")
}

/** "1 a 31 de dezembro de 2026": for the file's subtitle. */
export function describePeriodLong(value: ExportPeriod): string {
  return describeWith(value, "long")
}
