import { describe, expect, test } from "bun:test"

import { MAXIMUM_EVENTS_PER_QUERY } from "api/calendar-shared"

import type { CalendarEvent } from "@/lib/calendar/types"

import { exportWindows, isWindowTruncated, mergeWindowEvents } from "./collect"
import { inZone, NEW_YORK, SAO_PAULO } from "./test-zone"

function event(
  id: string,
  start: Date,
  end: Date,
  patch: Partial<CalendarEvent> = {}
): CalendarEvent {
  return {
    id,
    eventId: id,
    calendarId: "cal",
    title: id,
    description: null,
    allDay: false,
    links: [],
    start,
    end,
    createdBy: null,
    canEdit: true,
    canDelete: true,
    series: null,
    ...patch,
  }
}

const DAY_MS = 86_400_000

describe("exportWindows", () => {
  test("one day is one window of that day", () => {
    inZone(SAO_PAULO, () => {
      const start = new Date(2026, 11, 5)
      const end = new Date(2026, 11, 6)
      expect(exportWindows(start, end)).toEqual([{ start, end }])
    })
  })

  test("nothing for an empty or reversed range", () => {
    const day = new Date(2026, 11, 5)
    expect(exportWindows(day, day)).toEqual([])
    expect(exportWindows(day, new Date(2026, 11, 4))).toEqual([])
  })

  test("exactly 60 days stays a single window", () => {
    const start = new Date(2026, 0, 1)
    const end = new Date(2026, 2, 2)
    expect(exportWindows(start, end)).toHaveLength(1)
  })

  test("a 366-day year is seven back-to-back windows of at most 60 days", () => {
    for (const zone of [SAO_PAULO, NEW_YORK]) {
      inZone(zone, () => {
        const start = new Date(2028, 0, 1)
        const end = new Date(2029, 0, 1)
        const windows = exportWindows(start, end)

        expect(windows).toHaveLength(7)
        expect(windows[0]?.start).toEqual(start)
        expect(windows.at(-1)?.end).toEqual(end)
        windows.forEach((window, index) => {
          const days = (window.end.getTime() - window.start.getTime()) / DAY_MS
          // A DST change makes a window an hour longer or shorter.
          expect(days).toBeLessThanOrEqual(60.05)
          expect(days).toBeGreaterThan(0)
          // Every window starts at local midnight and none leaves a gap.
          expect(window.start.getHours()).toBe(0)
          if (index > 0) {
            expect(window.start).toEqual(windows[index - 1]?.end)
          }
        })
        // 6 × 60 days, then the 6 days that remain.
        expect(windows.at(-1)?.end.getTime()).toBe(end.getTime())
      })
    }
  })

  test("a window never exceeds what the API accepts", () => {
    inZone(NEW_YORK, () => {
      const windows = exportWindows(
        new Date(2026, 0, 1),
        new Date(2026, 11, 31)
      )
      for (const window of windows) {
        expect(window.end.getTime() - window.start.getTime()).toBeLessThan(
          62 * DAY_MS
        )
      }
    })
  })
})

// Built inside each test: a Date made outside `inZone` is in another zone.
const bounds = () => ({
  start: new Date(2026, 11, 1),
  end: new Date(2026, 11, 10),
})

describe("mergeWindowEvents", () => {
  test("an event seen by two windows appears once", () => {
    inZone(SAO_PAULO, () => {
      const { start, end } = bounds()
      const shared = event("a", new Date(2026, 11, 4), new Date(2026, 11, 6))
      const merged = mergeWindowEvents(
        [
          [shared],
          [shared, event("b", new Date(2026, 11, 8), new Date(2026, 11, 9))],
        ],
        start,
        end
      )
      expect(merged.map((item) => item.id)).toEqual(["a", "b"])
    })
  })

  test("drops what the server's padding brought in", () => {
    inZone(SAO_PAULO, () => {
      const { start, end } = bounds()
      const before = event(
        "before",
        new Date(2026, 10, 30),
        new Date(2026, 11, 1)
      )
      const after = event(
        "after",
        new Date(2026, 11, 10),
        new Date(2026, 11, 11)
      )
      const touching = event(
        "in",
        new Date(2026, 11, 9, 23),
        new Date(2026, 11, 10, 1)
      )
      const straddling = event(
        "wide",
        new Date(2026, 10, 20),
        new Date(2026, 11, 20)
      )
      expect(
        mergeWindowEvents(
          [[before, after, touching, straddling]],
          start,
          end
        ).map((item) => item.id)
      ).toEqual(["wide", "in"])
    })
  })

  test("orders by start, then id", () => {
    inZone(SAO_PAULO, () => {
      const { start, end } = bounds()
      const same = new Date(2026, 11, 3, 9)
      const merged = mergeWindowEvents(
        [
          [
            event("b", same, new Date(2026, 11, 3, 10)),
            event("a", same, new Date(2026, 11, 3, 10)),
            event("c", new Date(2026, 11, 2, 9), new Date(2026, 11, 2, 10)),
          ],
        ],
        start,
        end
      )
      expect(merged.map((item) => item.id)).toEqual(["c", "a", "b"])
    })
  })

  test("nothing in, nothing out", () => {
    const { start, end } = bounds()
    expect(mergeWindowEvents([], start, end)).toEqual([])
    expect(mergeWindowEvents([[], []], start, end)).toEqual([])
  })
})

describe("isWindowTruncated", () => {
  const day = new Date(Date.UTC(2026, 11, 3))
  const many = (count: number, patch: Partial<CalendarEvent> = {}) =>
    Array.from({ length: count }, (_, index) =>
      event(`e${index}`, day, day, patch)
    )

  test("only reaching the cap counts", () => {
    expect(isWindowTruncated(many(MAXIMUM_EVENTS_PER_QUERY - 1))).toBe(false)
    expect(isWindowTruncated(many(MAXIMUM_EVENTS_PER_QUERY))).toBe(true)
  })

  test("holidays ride on top of the cap", () => {
    const holidays = Array.from({ length: 5 }, (_, index) =>
      event(`br-2026-12-0${index + 1}-feriado`, day, day, {
        calendarId: "holidays",
      })
    )
    const nearlyFull = [...many(MAXIMUM_EVENTS_PER_QUERY - 1), ...holidays]
    expect(isWindowTruncated(nearlyFull)).toBe(false)
    expect(isWindowTruncated(nearlyFull, new Set(["holidays"]))).toBe(false)
    // By calendar id alone, whatever the holiday's own id looks like.
    const odd = [
      ...many(MAXIMUM_EVENTS_PER_QUERY - 1),
      event("x", day, day, { calendarId: "h" }),
    ]
    expect(isWindowTruncated(odd, new Set(["h"]))).toBe(false)
    expect(isWindowTruncated(odd)).toBe(true)
  })
})
