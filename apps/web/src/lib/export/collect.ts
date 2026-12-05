import { MAXIMUM_EVENTS_PER_QUERY } from "api/calendar-shared"

import { addDays } from "@/lib/calendar/dates"
import { eventsQueryOptions } from "@/lib/calendar/queries"
import type { CalendarEvent } from "@/lib/calendar/types"
import { queryClient } from "@/lib/query-client"

/**
 * The API answers at most 62 days per request, checked on the from/to sent
 * (unpadded); 60 is just a margin under that.
 */
const WINDOW_DAYS = 60
/** A year is seven windows: three at a time is quick without hammering. */
const CONCURRENCY = 3

/** The generated holidays have ids like "br-2026-12-25-natal". */
const HOLIDAY_ID = /^br-\d{4}-\d{2}-\d{2}-/

export type ExportWindow = { start: Date; end: Date }

/**
 * [start, end) cut into back-to-back windows of at most 60 calendar days.
 * Nothing for an empty or reversed range.
 */
export function exportWindows(start: Date, end: Date): ExportWindow[] {
  const windows: ExportWindow[] = []
  let cursor = start
  while (cursor.getTime() < end.getTime()) {
    const next = addDays(cursor, WINDOW_DAYS)
    const windowEnd = next.getTime() < end.getTime() ? next : end
    windows.push({ start: cursor, end: windowEnd })
    cursor = windowEnd
  }
  return windows
}

/**
 * Holidays are generated on top of the per-request cap, so they never count
 * towards "this window was cut". Told by their calendar when it is known,
 * and by the shape of their id otherwise.
 */
function isHoliday(
  event: CalendarEvent,
  holidayCalendarIds: ReadonlySet<string> | undefined
): boolean {
  return (
    holidayCalendarIds?.has(event.calendarId) === true ||
    HOLIDAY_ID.test(event.id)
  )
}

/** True when a window hit the server's cap, so events may be missing. */
export function isWindowTruncated(
  events: readonly CalendarEvent[],
  holidayCalendarIds?: ReadonlySet<string>
): boolean {
  let stored = 0
  for (const event of events) {
    if (!isHoliday(event, holidayCalendarIds)) {
      stored += 1
    }
  }
  return stored >= MAXIMUM_EVENTS_PER_QUERY
}

/**
 * The windows' events as one list: duplicates (an event spanning two windows
 * comes back from both) dropped, only what overlaps [start, end) kept (the
 * server pads each window by a day), ordered by start then id.
 */
export function mergeWindowEvents(
  windows: readonly (readonly CalendarEvent[])[],
  start: Date,
  end: Date
): CalendarEvent[] {
  const byId = new Map<string, CalendarEvent>()
  for (const events of windows) {
    for (const event of events) {
      if (
        event.end.getTime() > start.getTime() &&
        event.start.getTime() < end.getTime()
      ) {
        byId.set(event.id, event)
      }
    }
  }
  return [...byId.values()].toSorted(
    (a, b) =>
      a.start.getTime() - b.start.getTime() ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  )
}

function abortError(signal: AbortSignal): unknown {
  return (
    signal.reason ?? new DOMException("The export was cancelled", "AbortError")
  )
}

/** Rejects as soon as `signal` aborts, whatever `promise` is doing. */
function abortable<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) {
    return promise
  }
  if (signal.aborted) {
    return Promise.reject(abortError(signal))
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortError(signal))
    signal.addEventListener("abort", onAbort, { once: true })
    promise.then(resolve, reject).finally(() => {
      signal.removeEventListener("abort", onAbort)
    })
  })
}

/**
 * Every event overlapping [start, end), a window at a time through the
 * calendar's own query cache (so what is already on screen is not fetched
 * again). `truncated` means some window reached the server's cap, so the
 * file would be missing events and the person should be told.
 *
 * Aborting rejects right away and starts no further window.
 */
export async function fetchExportEvents(args: {
  spaceId: string
  start: Date
  end: Date
  signal?: AbortSignal
  /** Calendars of kind "holidays", when known (they are never capped). */
  holidayCalendarIds?: ReadonlySet<string>
}): Promise<{ events: CalendarEvent[]; truncated: boolean }> {
  const { spaceId, start, end, signal, holidayCalendarIds } = args
  const windows = exportWindows(start, end)
  const results: CalendarEvent[][] = windows.map(() => [])
  let truncated = false
  let next = 0
  let failed = false

  async function worker() {
    while (!failed) {
      if (signal?.aborted) {
        throw abortError(signal)
      }
      const index = next
      next += 1
      const window = windows[index]
      if (!window) {
        return
      }
      try {
        // Windows are fetched one after another per worker on purpose.
        // oxlint-disable-next-line no-await-in-loop
        const events = await abortable(
          queryClient.fetchQuery({
            ...eventsQueryOptions(spaceId, window),
            // Every export reads the server, not a window up to 30s old.
            staleTime: 0,
          }),
          signal
        )
        results[index] = events
        truncated ||= isWindowTruncated(events, holidayCalendarIds)
      } catch (error) {
        failed = true
        throw error
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, windows.length) }, worker)
  )

  return { events: mergeWindowEvents(results, start, end), truncated }
}
