import { addDays, startOfDay, toDateKey } from "web/calendar/dates"

/** A long event still stops somewhere: the grid never shows more than this. */
const MAX_DAYS = 62

/**
 * Items per local day ("YYYY-MM-DD"), a multi-day item on every day it
 * touches. `end` is exclusive, so an event ending at midnight stays off the
 * next day; a zero-length one counts on its start day.
 */
export function eventsByDay<T extends { start: Date; end: Date }>(
  items: T[]
): Map<string, T[]> {
  const map = new Map<string, T[]>()
  for (const item of items) {
    const endMs = item.end.getTime()
    let day = startOfDay(item.start)
    let count = 0
    do {
      const key = toDateKey(day)
      const list = map.get(key)
      if (list) list.push(item)
      else map.set(key, [item])
      day = addDays(day, 1)
      count++
    } while (day.getTime() < endMs && count < MAX_DAYS)
  }
  return map
}
