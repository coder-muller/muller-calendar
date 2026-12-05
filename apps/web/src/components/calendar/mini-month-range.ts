import {
  addDays,
  isSameDay,
  parseDateKey,
  selectionFromRange,
  startOfDay,
  toDateKey,
  visibleDays,
  visibleRange,
} from "@/lib/calendar/dates"

/**
 * The pure half of dragging a period in the mini month: which cells a band
 * covers and where it breaks, what the pointer is over, where the chip sits,
 * what a Shift+Arrow does, and how a period is named. No DOM, no React, so it
 * all runs under `bun test`.
 */

/** How a day sits in a band: `start`/`end` are the rounded ends of a row. */
export type Band = { start: boolean; end: boolean } | null

/**
 * The band's shape for each day of the grid. `range.end` is exclusive. A band
 * breaks at the week's edges, so each row gets its own rounded ends.
 */
export function bandsFor(
  days: readonly Date[],
  range: { start: Date; end: Date } | undefined
): Band[] {
  const inRange = (day: Date | undefined): day is Date =>
    range !== undefined &&
    day !== undefined &&
    day >= range.start &&
    day < range.end

  return days.map((day, index) => {
    if (!inRange(day)) return null
    return {
      start: day.getDay() === 0 || !inRange(days[index - 1]),
      end: day.getDay() === 6 || !inRange(days[index + 1]),
    }
  })
}

/** A range as a string, to tell whether two of them are the same one. */
export function rangeKey(range: { start: Date; end: Date } | undefined) {
  return range ? `${toDateKey(range.start)}/${toDateKey(range.end)}` : "none"
}

/** What `elementFromPoint` hands back, as far as the hit test cares. */
export type HitElement = {
  closest(selector: string): HitElement | null
  getAttribute(name: string): string | null
}

function isHitElement(value: unknown): value is HitElement {
  return (
    typeof value === "object" &&
    value !== null &&
    "closest" in value &&
    typeof value.closest === "function" &&
    "getAttribute" in value &&
    typeof value.getAttribute === "function"
  )
}

/** For `dayFromElement`: whether an element is inside the grid `root`. */
export function containedIn(root: Node): (element: HitElement) => boolean {
  return (element) => element instanceof Node && root.contains(element)
}

/**
 * The day of the cell under a point (`target` is what `elementFromPoint` or
 * an event hands back), or null when it is not over a cell of this grid (the
 * weekday row, the chip, another part of the page). Cells, not the day
 * buttons, are the targets: the gaps between the round buttons belong to a
 * day too, or the selection would flicker as it crosses.
 */
export function dayFromElement(
  target: unknown,
  within: (element: HitElement) => boolean
): Date | null {
  if (!isHitElement(target)) return null
  const cell = target.closest("[data-cell]")
  if (!cell || !within(cell)) return null
  const key = cell.getAttribute("data-cell")
  return key ? parseDateKey(key) : null
}

/** Whether a finger has moved far enough from where it landed to be a scroll. */
export function exceedsSlop(dx: number, dy: number, slop: number): boolean {
  return dx * dx + dy * dy > slop * slop
}

/** Where the arrow keys go, in days. */
const ARROW_STEPS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
}

/**
 * The day a movement key lands on from `day`, or null for any other key.
 * Home and End go to the row's ends. Shared by the plain move and by the
 * Shift version that extends a period, so the two can never disagree.
 */
export function keyboardTarget(key: string, day: Date): Date | null {
  const step = ARROW_STEPS[key]
  if (step !== undefined) return addDays(day, step)
  if (key === "Home") return addDays(day, -day.getDay())
  if (key === "End") return addDays(day, 6 - day.getDay())
  return null
}

/**
 * Shift+key from the focused `day`: the pending period (`previous`, if one is
 * already growing) moves its far end to the key's target, and its origin stays
 * the day the Shift-selection began on. Null when the key does not move.
 */
export function extendKeyboardRange(
  previous: { origin: Date } | null,
  day: Date,
  key: string
): { origin: Date; current: Date } | null {
  const current = keyboardTarget(key, day)
  if (!current) return null
  return { origin: previous?.origin ?? startOfDay(day), current }
}

/** What the mini month draws and names while a period is being chosen. */
export type ResolvedBand = { start: Date; end: Date; label: string }

/**
 * The period a drag from `from` to `to` will turn into: the band as the
 * calendar will show it (a long drag snaps to whole weeks, at most six) and
 * its name for the chip. "1 semana" is only an exact Sunday-to-Saturday week;
 * on a phone the week is three days from the first, which is "3 dias".
 */
export function resolveSelection(
  from: Date,
  to: Date,
  compact: boolean
): ResolvedBand {
  const selection = selectionFromRange(from, to, { compact })
  const options = { compact, count: selection.count }
  const days = visibleDays(selection.view, selection.date, options).length
  const { start, end } = visibleRange(selection.view, selection.date, options)

  if (selection.view === "weeks") {
    return { start, end, label: `${days / 7} semanas` }
  }
  if (selection.view === "week" && !compact) {
    return { start, end, label: "1 semana" }
  }
  return { start, end, label: days === 1 ? "1 dia" : `${days} dias` }
}

/** The band when the caller does not snap anything: the days dragged over. */
export function plainSelection(from: Date, to: Date): ResolvedBand {
  const [first, last] = from <= to ? [from, to] : [to, from]
  const start = startOfDay(first)
  const end = addDays(startOfDay(last), 1)
  let days = 0
  for (let day = start; day < end; day = addDays(day, 1)) days += 1
  return { start, end, label: days === 1 ? "1 dia" : `${days} dias` }
}

const dayFormat = new Intl.DateTimeFormat("pt-BR", { day: "numeric" })
const monthFormat = new Intl.DateTimeFormat("pt-BR", { month: "long" })

function dayAndMonth(date: Date, withYear: boolean): string {
  const text = `${dayFormat.format(date)} de ${monthFormat.format(date)}`
  return withYear ? `${text} de ${date.getFullYear()}` : text
}

/** "9 a 13 de novembro", "29 de outubro a 2 de novembro", "12 de março". */
export function describeSpan(first: Date, last: Date): string {
  if (isSameDay(first, last)) return dayAndMonth(first, false)
  const sameYear = first.getFullYear() === last.getFullYear()
  if (sameYear && first.getMonth() === last.getMonth()) {
    return `${dayFormat.format(first)} a ${dayAndMonth(last, false)}`
  }
  return `${dayAndMonth(first, !sameYear)} a ${dayAndMonth(last, !sameYear)}`
}

const shortMonthFormat = new Intl.DateTimeFormat("pt-BR", { month: "short" })

function shortDay(date: Date, withYear: boolean): string {
  const month = shortMonthFormat.format(date).replace(/\.$/, "")
  const text = `${date.getDate()} ${month}`
  return withYear ? `${text} ${date.getFullYear()}` : text
}

/** The readout's span: "15 dez", "9 – 13 nov", "29 nov – 19 dez". */
export function shortSpan(first: Date, last: Date): string {
  if (isSameDay(first, last)) return shortDay(first, false)
  const sameYear = first.getFullYear() === last.getFullYear()
  if (sameYear && first.getMonth() === last.getMonth()) {
    return `${first.getDate()} – ${shortDay(last, false)}`
  }
  return `${shortDay(first, !sameYear)} – ${shortDay(last, !sameYear)}`
}

/** For the live region: "5 dias, 9 a 13 de novembro". `end` is exclusive. */
export function announceRange(band: ResolvedBand): string {
  return `${band.label}, ${describeSpan(band.start, addDays(band.end, -1))}`
}

/** "5 dias" into its number and its word, so the number can be set in mono. */
export function chipParts(label: string): { count: string; unit: string } {
  const space = label.indexOf(" ")
  if (space === -1) return { count: label, unit: "" }
  return { count: label.slice(0, space), unit: label.slice(space + 1) }
}
