import { useCallback, useMemo, useState, useSyncExternalStore } from "react"
import { useNavigate, useSearch } from "@tanstack/react-router"

import { parseCalendarSearch } from "@/lib/calendar/search"
import {
  isMonthGridView,
  preloadMonthView,
} from "@/components/calendar/views/lazy-month"
import { useCompactWeek } from "@/components/calendar/use-compact-week"

import {
  isRangeView,
  isSameDay,
  parseDateKey,
  selectionFromRange,
  shiftAnchor,
  startOfDay,
  toDateKey,
  visibleRange,
  type CalendarView,
} from "@/lib/calendar/dates"

const DEFAULT_VIEW: CalendarView = "week"

/** The last move, for the slide: -1 earlier, 1 later, 0 none (or a new view). */
export type CalendarDirection = -1 | 0 | 1

export type CalendarNav = {
  view: CalendarView
  /** Any day of the period on screen (today when the URL has no date). */
  anchor: Date
  direction: CalendarDirection
  /** Phone: the week view is three days starting at the anchor. */
  compact: boolean
  /** Only for "days" and "weeks": how many days / weeks are on screen. */
  count: number | undefined
  setView: (view: CalendarView) => void
  goToday: () => void
  go: (direction: -1 | 1) => void
  goToDate: (date: Date, view?: CalendarView) => void
  /** A period dragged in the mini month (inclusive days, any order). */
  selectRange: (from: Date, to: Date) => void
}

function subscribeToNewDay(onChange: () => void) {
  let timer = 0
  const schedule = () => {
    const now = new Date()
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
    timer = window.setTimeout(
      () => {
        onChange()
        schedule()
      },
      next.getTime() - now.getTime() + 1000
    )
  }
  schedule()
  // A sleeping tab can miss its timer: check again when it wakes.
  const wake = () => onChange()
  document.addEventListener("visibilitychange", wake)
  return () => {
    window.clearTimeout(timer)
    document.removeEventListener("visibilitychange", wake)
  }
}

/** Local midnight of today, read outside render so components stay pure. */
export function currentDay(): Date {
  return startOfDay(new Date())
}

/** Local midnight of today; changes by itself when the day rolls over. */
export function useToday(): Date {
  const key = useSyncExternalStore(
    subscribeToNewDay,
    () => toDateKey(new Date()),
    () => toDateKey(new Date())
  )
  return useMemo(() => parseDateKey(key) ?? new Date(0), [key])
}

/**
 * The calendar's place, read from and written to the URL (`view`, `date`,
 * and `count` for a custom period of days / weeks).
 *
 * History: changing the VIEW (or the count of a custom period) pushes an entry, so Back returns from a day to
 * the month it was opened from. Stepping through PERIODS (‹ › Hoje, a day of
 * the mini month, shortcuts) replaces the entry, so twenty "next week"
 * presses do not need twenty Backs. The defaults (week, today) are left out
 * of the URL, so `/calendar` is always "now".
 */
export function useCalendarNav(): CalendarNav {
  // The router merges the RAW search of parent routes (they have no
  // validation), so what comes back may still hold values our own
  // `validateSearch` dropped: validate again here (memoized on the router's search
  // object).
  const rawSearch = useSearch({ from: "/_authed/_shell/calendar" })
  const search = useMemo(() => parseCalendarSearch(rawSearch), [rawSearch])
  const navigate = useNavigate()
  const today = useToday()
  const compact = useCompactWeek()

  const view = search.view ?? DEFAULT_VIEW
  const count = isRangeView(view) ? search.count : undefined
  const dateKey = search.date
  const anchor = useMemo(
    () => (dateKey ? parseDateKey(dateKey) : null) ?? today,
    [dateKey, today]
  )

  // The direction comes from comparing where we were with where we are, so
  // back/forward and the mini month slide the right way too, not just ‹ ›.
  const periodStart = visibleRange(view, anchor, {
    compact,
    count,
  }).start.getTime()
  const [seen, setSeen] = useState<{
    view: CalendarView
    count: number | undefined
    compact: boolean
    periodStart: number
    direction: CalendarDirection
  }>({ view, count, compact, periodStart, direction: 0 })
  let direction = seen.direction
  if (
    seen.view !== view ||
    seen.count !== count ||
    seen.compact !== compact ||
    seen.periodStart !== periodStart
  ) {
    direction =
      seen.view !== view || seen.count !== count || seen.compact !== compact
        ? 0
        : periodStart > seen.periodStart
          ? 1
          : -1
    setSeen({ view, count, compact, periodStart, direction })
  }

  const commit = useCallback(
    (nextView: CalendarView, nextDate: Date, nextCount?: number) => {
      // Every way into the month (the switch, `M`, the palette, a day of the
      // mini month's range) starts its code here, before the URL changes.
      if (isMonthGridView(nextView)) preloadMonthView()
      const writtenCount = isRangeView(nextView) ? nextCount : undefined
      void navigate({
        to: "/calendar",
        search: {
          view: nextView === DEFAULT_VIEW ? undefined : nextView,
          count: writtenCount,
          date: isSameDay(nextDate, today) ? undefined : toDateKey(nextDate),
        },
        replace: nextView === view && writtenCount === count,
      })
    },
    [navigate, today, view, count]
  )

  return useMemo<CalendarNav>(
    () => ({
      view,
      anchor,
      direction,
      compact,
      count,
      setView: (next) => {
        if (next === view) return
        // A range view needs a length: only the current one is kept, so asking
        // for "days" / "weeks" without one on screen is a no-op.
        if (isRangeView(next) && count === undefined) return
        commit(next, anchor, count)
      },
      goToday: () => commit(view, today, count),
      go: (step) =>
        commit(
          view,
          shiftAnchor(view, anchor, step, { compact, count }),
          count
        ),
      goToDate: (date, next = view) =>
        commit(next, startOfDay(date), next === view ? count : undefined),
      selectRange: (from, to) => {
        const selection = selectionFromRange(from, to, { compact })
        commit(selection.view, selection.date, selection.count)
      },
    }),
    [view, anchor, direction, compact, count, commit, today]
  )
}
