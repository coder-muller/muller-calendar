import { useMemo } from "react"

import { useVisibleEvents } from "@/lib/calendar/queries"
import {
  addDays,
  startOfDay,
  toDateKey,
  visibleRange,
} from "@/lib/calendar/dates"

/**
 * The days of the mini month's 42-day grid that have at least one event of a
 * calendar that is not hidden (a multi-day event marks each of its days).
 * It asks for the same window the month view would, so the two share a cache
 * entry when they show the same month.
 */
export function useMarkedDays(month: Date): ReadonlySet<string> {
  const monthTime = month.getTime()
  const range = useMemo(
    () => visibleRange("month", new Date(monthTime)),
    [monthTime]
  )
  const { data } = useVisibleEvents(range)

  return useMemo(() => {
    const marked = new Set<string>()
    const lastDay = addDays(range.end, -1)

    for (const event of data) {
      let day = startOfDay(event.start)
      if (day < range.start) day = range.start
      // `end` is exclusive: an event ending at midnight does not touch that day.
      const last = startOfDay(
        new Date(Math.max(event.end.getTime() - 1, event.start.getTime()))
      )
      while (day <= last && day <= lastDay) {
        marked.add(toDateKey(day))
        day = addDays(day, 1)
      }
    }
    return marked
  }, [data, range])
}
