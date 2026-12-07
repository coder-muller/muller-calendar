/**
 * Calendar date helpers. Everything is local time and weeks start on Sunday
 * (pt-BR convention). Days are stepped with calendar arithmetic (`setDate`),
 * never by adding 24h of milliseconds, so a DST change cannot skew a day.
 */

export type CalendarView = "day" | "week" | "month" | "days" | "weeks"

/** Longest "days" period (a full week is the "week" view). */
export const MAX_RANGE_DAYS = 7
/** Longest "weeks" period. */
export const MAX_RANGE_WEEKS = 6
const MIN_RANGE_COUNT = 2

export const LOCALE = "pt-BR"
/** One calendar day of plain milliseconds; DST days are not exactly this. */
export const MS_PER_DAY = 86_400_000
const MINUTES_PER_DAY = 24 * 60
/** A month grid is always six weeks, so the layout never jumps in height. */
const MONTH_GRID_DAYS = 42

export function pad(value: number, width = 2): string {
  return String(value).padStart(width, "0")
}

export function toDateKey(date: Date): string {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** Whether both dates fall in the same local year. */
export function sameYear(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear()
}

/** Local midnight of a `YYYY-MM-DD` key, or null when it is not a real date. */
export function parseDateKey(key: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key)
  if (!match) {
    return null
  }
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])

  const date = new Date(2000, 0, 1)
  date.setFullYear(year, month - 1, day)
  // Rolled-over input ("2026-02-31") changes a part; reject it.
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null
  }
  return date
}

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

/** Keeps the time of day (wall clock), like `setDate` does across DST. */
export function addDays(date: Date, amount: number): Date {
  const next = new Date(date)
  next.setDate(next.getDate() + amount)
  return next
}

/** Real elapsed time, so it is plain millisecond math. */
export function addMinutes(date: Date, amount: number): Date {
  return new Date(date.getTime() + amount * 60_000)
}

/** Jan 31 + 1 month is Feb 28/29, not March 3. */
export function addMonths(date: Date, amount: number): Date {
  const next = new Date(date)
  const day = next.getDate()
  next.setDate(1)
  next.setMonth(next.getMonth() + amount)
  const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate()
  next.setDate(Math.min(day, lastDay))
  return next
}

export function startOfWeek(date: Date): Date {
  const day = startOfDay(date)
  return addDays(day, -day.getDay())
}

export function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

export function isSameMonth(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()
}

export function isWeekend(date: Date): boolean {
  const day = date.getDay()
  return day === 0 || day === 6
}

/** Wall-clock minutes since local midnight (the grid's vertical axis). */
export function minutesOfDay(date: Date): number {
  return date.getHours() * 60 + date.getMinutes()
}

/** The wall-clock time `minutes` after midnight of `day`. */
export function atMinutes(day: Date, minutes: number): Date {
  const date = startOfDay(day)
  date.setHours(0, minutes, 0, 0)
  return date
}

export function snapMinutes(minutes: number, step = 15): number {
  return Math.round(minutes / step) * step
}

/** `a - b` in minutes of real elapsed time (may be fractional). */
export function differenceInMinutes(a: Date, b: Date): number {
  return (a.getTime() - b.getTime()) / 60_000
}

/** How many days the week view shows on a phone. */
const COMPACT_WEEK_DAYS = 3

/**
 * `compact` is the phone's week: three days starting at the anchor itself
 * (not at the week's Sunday). It only changes the `week` view.
 *
 * `count` is how many days ("days") or weeks ("weeks") a custom period spans;
 * the other views ignore it.
 */
export type SpanOptions = { compact?: boolean; count?: number }

/** The views whose length is a free `count` (a period dragged by the user). */
export function isRangeView(view: CalendarView): view is "days" | "weeks" {
  return view === "days" || view === "weeks"
}

/** A range view's count forced into its allowed range (2..7 days, 2..6 weeks). */
export function clampCount(view: "days" | "weeks", count: number): number {
  const max = view === "days" ? MAX_RANGE_DAYS : MAX_RANGE_WEEKS
  const whole = Number.isFinite(count) ? Math.trunc(count) : MIN_RANGE_COUNT
  return Math.min(max, Math.max(MIN_RANGE_COUNT, whole))
}

export function visibleDays(
  view: CalendarView,
  anchor: Date,
  { compact = false, count }: SpanOptions = {}
): Date[] {
  const day = startOfDay(anchor)

  if (view === "day") {
    return [day]
  }

  if (view === "days") {
    const length = clampCount(view, count ?? MIN_RANGE_COUNT)
    return Array.from({ length }, (_, index) => addDays(day, index))
  }

  if (view === "weeks") {
    const length = clampCount(view, count ?? MIN_RANGE_COUNT) * 7
    const first = startOfWeek(day)
    return Array.from({ length }, (_, index) => addDays(first, index))
  }

  if (view === "week" && compact) {
    return Array.from({ length: COMPACT_WEEK_DAYS }, (_, index) =>
      addDays(day, index)
    )
  }

  const first =
    view === "week" ? startOfWeek(day) : startOfWeek(startOfMonth(day))
  const length = view === "week" ? 7 : MONTH_GRID_DAYS
  return Array.from({ length }, (_, index) => addDays(first, index))
}

/** `end` is exclusive: local midnight after the last visible day. */
export function visibleRange(
  view: CalendarView,
  anchor: Date,
  options: SpanOptions = {}
): { start: Date; end: Date } {
  const days = visibleDays(view, anchor, options)
  const first = days[0] ?? startOfDay(anchor)
  const last = days[days.length - 1] ?? first
  return { start: first, end: addDays(last, 1) }
}

export function shiftAnchor(
  view: CalendarView,
  anchor: Date,
  direction: -1 | 1,
  { compact = false, count }: SpanOptions = {}
): Date {
  if (view === "day") {
    return addDays(anchor, direction)
  }
  if (view === "days") {
    return addDays(
      anchor,
      direction * clampCount(view, count ?? MIN_RANGE_COUNT)
    )
  }
  if (view === "weeks") {
    return addDays(
      anchor,
      direction * clampCount(view, count ?? MIN_RANGE_COUNT) * 7
    )
  }
  if (view === "week") {
    return addDays(anchor, direction * (compact ? COMPACT_WEEK_DAYS : 7))
  }
  return addMonths(anchor, direction)
}

const monthYearFormat = new Intl.DateTimeFormat(LOCALE, {
  month: "long",
  year: "numeric",
})
const dayRangeFormat = new Intl.DateTimeFormat(LOCALE, {
  weekday: "long",
  day: "numeric",
  month: "long",
})
const dayLongFormat = new Intl.DateTimeFormat(LOCALE, {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
})
const monthLongFormat = new Intl.DateTimeFormat(LOCALE, { month: "long" })
const monthShortFormat = new Intl.DateTimeFormat(LOCALE, { month: "short" })
const weekdayShortFormat = new Intl.DateTimeFormat(LOCALE, {
  weekday: "short",
})

/** pt-BR abbreviations come with a trailing dot ("dez."); we never show it. */
function withoutDot(text: string): string {
  return text.replace(/\./g, "")
}

export function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase(LOCALE) + text.slice(1)
}

/**
 * "Dezembro de 2026". A custom period is named after the month of its middle
 * day, where most of it lies: weeks dragged from 2 to 24 Dec start on Sunday
 * 29 Nov, and calling them "Novembro" would name the wrong month.
 */
export function formatToolbarTitle(
  view: CalendarView,
  anchor: Date,
  options: SpanOptions = {}
): string {
  if (!isRangeView(view)) {
    return capitalize(monthYearFormat.format(anchor))
  }
  const days = visibleDays(view, anchor, options)
  const middle = days[Math.floor(days.length / 2)] ?? anchor
  return capitalize(monthYearFormat.format(middle))
}

/** The secondary line under the title: what exactly is on screen. */
export function formatToolbarRange(
  view: CalendarView,
  anchor: Date,
  options: SpanOptions = {}
): string {
  if (view === "day") {
    return dayRangeFormat.format(anchor)
  }

  if (view === "month") {
    const first = startOfMonth(anchor)
    const lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0)
    return `1 – ${lastDay.getDate()} de ${monthLongFormat.format(first)}`
  }

  return formatDaysSpan(visibleDays(view, anchor, options), anchor)
}

function formatDayMonth(date: Date, withYear: boolean): string {
  const month = withoutDot(monthShortFormat.format(date))
  const base = `${date.getDate()} ${month}`
  return withYear ? `${base} ${date.getFullYear()}` : base
}

/** "9 – 13 nov", "29 nov – 5 dez", "28 dez 2026 – 3 jan 2027". */
function formatDaysSpan(days: Date[], fallback: Date): string {
  const first = days[0] ?? fallback
  const last = days[days.length - 1] ?? first
  const sameYearSpan = sameYear(first, last)
  const sameMonth = sameYearSpan && first.getMonth() === last.getMonth()

  if (sameMonth) {
    return `${first.getDate()} – ${formatDayMonth(last, false)}`
  }
  return `${formatDayMonth(first, !sameYearSpan)} – ${formatDayMonth(last, !sameYearSpan)}`
}

/**
 * The name of a view's span: "Dia", "Semana", "Mês", "3 dias", "2 semanas".
 * Used by the toolbar segment and the drag chip.
 */
export function spanLabel(view: CalendarView, count?: number): string {
  if (view === "day") return "Dia"
  if (view === "week") return "Semana"
  if (view === "month") return "Mês"
  const n = clampCount(view, count ?? MIN_RANGE_COUNT)
  return view === "days" ? `${n} dias` : `${n} semanas`
}

/** What a dragged (or clicked) period turns into: a view plus its count. */
export type RangeSelection = { view: CalendarView; date: Date; count?: number }

/** Whole calendar days from `a` to `b` (DST-safe: compares UTC midnights). */
export function calendarDaysBetween(a: Date, b: Date): number {
  const from = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())
  const to = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate())
  return Math.round((to - from) / MS_PER_DAY)
}

/**
 * Maps a period dragged in the mini month (`a` and `b` are inclusive days, in
 * any order) to the view that shows it: one day is the day view, exactly
 * Sunday to Saturday is the week view, 2-7 other days are a time grid of N
 * days, and longer periods become whole weeks (at most six, the first six when
 * it is longer). On a phone the week view is already three days from the
 * anchor, so three days is the week there, not a duplicate "3 dias".
 */
export function selectionFromRange(
  a: Date,
  b: Date,
  { compact = false }: { compact?: boolean } = {}
): RangeSelection {
  const first = startOfDay(a)
  const second = startOfDay(b)
  const [start, end] = first <= second ? [first, second] : [second, first]
  const length = calendarDaysBetween(start, end) + 1

  if (length === 1) {
    return { view: "day", date: start }
  }
  if (length === 7 && start.getDay() === 0 && !compact) {
    return { view: "week", date: start }
  }
  if (compact && length === 3) {
    return { view: "week", date: start }
  }
  if (length <= MAX_RANGE_DAYS) {
    return { view: "days", date: start, count: length }
  }

  const weekStart = startOfWeek(start)
  const weeks = Math.ceil((calendarDaysBetween(weekStart, end) + 1) / 7)
  return {
    view: "weeks",
    date: weekStart,
    count: clampCount("weeks", weeks),
  }
}

/** 24h, "14:30": written by hand so no locale quirk adds "h" or AM/PM. */
export function formatTime(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function formatTimeRange(start: Date, end: Date): string {
  return `${formatTime(start)} – ${formatTime(end)}`
}

/** "15 min", "1 h", "1 h 30 min", "2 dias" (days win over hours). */
export function formatDuration(minutes: number): string {
  const total = Math.max(0, Math.round(minutes))

  if (total >= MINUTES_PER_DAY) {
    const days = Math.floor(total / MINUTES_PER_DAY)
    const hours = Math.floor((total % MINUTES_PER_DAY) / 60)
    const dayLabel = `${days} ${days === 1 ? "dia" : "dias"}`
    return hours > 0 ? `${dayLabel} ${hours} h` : dayLabel
  }

  const hours = Math.floor(total / 60)
  const rest = total % 60
  if (hours === 0) {
    return `${rest} min`
  }
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** "DOM", "SEG", … */
export function formatWeekdayShort(date: Date): string {
  return withoutDot(weekdayShortFormat.format(date))
    .slice(0, 3)
    .toLocaleUpperCase(LOCALE)
}

/** "quinta-feira, 3 de dezembro de 2026" */
export function formatDayLong(date: Date): string {
  return dayLongFormat.format(date)
}

/** "DEZ" */
export function formatMonthShort(date: Date): string {
  return withoutDot(monthShortFormat.format(date)).toLocaleUpperCase(LOCALE)
}

/** "GMT-3" or "GMT+5:30", from the offset so exotic zone names never appear. */
export function timeZoneLabel(date: Date): string {
  const offset = -date.getTimezoneOffset()
  if (offset === 0) {
    return "GMT"
  }
  const sign = offset > 0 ? "+" : "-"
  const hours = Math.floor(Math.abs(offset) / 60)
  const minutes = Math.abs(offset) % 60
  return `GMT${sign}${hours}${minutes > 0 ? `:${pad(minutes)}` : ""}`
}

/**
 * The time-grid gutter label: "08:00". Same shape as `formatTime`, so the
 * gutter and the event times read as one system, and a fixed width keeps the
 * column from shifting between "9h" and "10h".
 */
export function formatHourLabel(hour: number): string {
  return `${pad(hour)}:00`
}

/** The phone gutter's label: "10h". Narrower than "10:00", in the UI font. */
export function formatHourLabelShort(hour: number): string {
  return `${hour}h`
}

/** 570 → "09:30". */
export function formatMinutes(minutes: number): string {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`
}
