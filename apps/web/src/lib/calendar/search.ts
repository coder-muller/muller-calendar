import {
  MAX_RANGE_DAYS,
  MAX_RANGE_WEEKS,
  parseDateKey,
  type CalendarView,
} from "@/lib/calendar/dates"

const VIEWS = ["day", "week", "month", "days", "weeks"] as const

function parseView(value: unknown): CalendarView | null {
  return VIEWS.find((view) => view === value) ?? null
}

/**
 * TanStack may hand the value over as a number or as a numeric string. Like
 * Zod's coercion, only finite whole numbers pass ("3", "03", " 3 ", "3e0").
 */
function parseCount(value: unknown): number | null {
  const count =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : Number.NaN
  return Number.isInteger(count) ? count : null
}

/**
 * Where the calendar is, kept in the URL so reload and back/forward keep the
 * place. Everything is optional on purpose: `/calendar` is "this week, today",
 * so the links to it elsewhere in the app need no search, and the defaults are
 * resolved by `useCalendarNav`.
 */
export type CalendarSearch = {
  view?: CalendarView
  /** `YYYY-MM-DD`: any day of the period on screen. */
  date?: string
  /** Only with `view` "days" (2..7) or "weeks" (2..6): the length of the period. */
  count?: number
}

/**
 * Turns whatever the URL held into a valid `CalendarSearch`. Anything invalid
 * (a typo, an old link, "2026-02-31") is dropped silently and the default takes
 * its place; the page never shows an error for it.
 *
 * A custom period is meaningless without its length: with no valid `count`
 * both `view` and `count` are dropped. The count of any other view is dropped
 * on its own.
 *
 * It is pure so it can run both as the route's `validateSearch` and on what
 * `useSearch` returns: the router merges the RAW search of parent routes
 * (which have no validation), so the route's own validation alone can leak.
 */
export function parseCalendarSearch(
  raw: Record<string, unknown>
): CalendarSearch {
  const view = parseView(raw.view)
  const date =
    typeof raw.date === "string" && parseDateKey(raw.date) !== null
      ? raw.date
      : null

  let range: Pick<CalendarSearch, "view" | "count"> = {}
  if (view === "days" || view === "weeks") {
    const max = view === "days" ? MAX_RANGE_DAYS : MAX_RANGE_WEEKS
    const count = parseCount(raw.count)
    if (count !== null && count >= 2 && count <= max) {
      range = { view, count }
    }
  } else if (view) {
    range = { view }
  }

  return { ...range, ...(date === null ? {} : { date }) }
}
