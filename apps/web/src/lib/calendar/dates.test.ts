import { describe, expect, test } from "bun:test"

import {
  addDays,
  addMonths,
  formatDuration,
  formatHourLabel,
  formatHourLabelShort,
  formatMonthShort,
  formatTime,
  formatToolbarRange,
  formatToolbarTitle,
  formatWeekdayShort,
  parseDateKey,
  shiftAnchor,
  snapMinutes,
  startOfWeek,
  timeZoneLabel,
  toDateKey,
  visibleDays,
  visibleRange,
} from "./dates"

describe("date keys", () => {
  test("round-trip through local parts", () => {
    const date = new Date(2026, 11, 3, 23, 59)
    expect(toDateKey(date)).toBe("2026-12-03")
    expect(toDateKey(parseDateKey("2026-12-03")!)).toBe("2026-12-03")
  })

  test("reject rolled-over and malformed keys", () => {
    expect(parseDateKey("2026-02-31")).toBeNull()
    expect(parseDateKey("2026-13-01")).toBeNull()
    expect(parseDateKey("2026-1-1")).toBeNull()
    expect(parseDateKey("hoje")).toBeNull()
  })
})

describe("arithmetic", () => {
  test("addMonths clamps the day of month", () => {
    expect(toDateKey(addMonths(new Date(2026, 0, 31), 1))).toBe("2026-02-28")
    expect(toDateKey(addMonths(new Date(2028, 0, 31), 1))).toBe("2028-02-29")
    expect(toDateKey(addMonths(new Date(2026, 0, 15), -1))).toBe("2025-12-15")
  })

  test("addDays steps calendar days across any DST change", () => {
    // Every month of a year, so whichever zone runs the test crosses a change.
    for (let month = 0; month < 12; month += 1) {
      const start = new Date(2026, month, 1, 0, 0)
      for (let step = 0; step < 40; step += 1) {
        const next = addDays(start, step)
        expect(next.getHours()).toBe(0)
        expect(toDateKey(next)).toBe(toDateKey(new Date(2026, month, 1 + step)))
      }
    }
  })

  test("snapMinutes rounds to the step", () => {
    expect(snapMinutes(7)).toBe(0)
    expect(snapMinutes(8)).toBe(15)
    expect(snapMinutes(52, 30)).toBe(60)
  })
})

describe("visible days", () => {
  test("weeks start on Sunday", () => {
    // 2026-12-03 is a Thursday.
    const days = visibleDays("week", new Date(2026, 11, 3))
    expect(days).toHaveLength(7)
    expect(days[0]?.getDay()).toBe(0)
    expect(toDateKey(days[0])).toBe("2026-11-29")
    expect(toDateKey(startOfWeek(new Date(2026, 11, 6)))).toBe("2026-12-06")
  })

  test("a month grid is always 42 days from the Sunday on/before the 1st", () => {
    for (let month = 0; month < 24; month += 1) {
      const days = visibleDays("month", new Date(2026, month, 10))
      expect(days).toHaveLength(42)
      expect(days[0]?.getDay()).toBe(0)
      const first = new Date(2026, month, 1)
      expect(days[0].getTime()).toBeLessThanOrEqual(first.getTime())
      expect(addDays(days[0], 7).getTime()).toBeGreaterThan(first.getTime())
    }
  })

  test("range end is exclusive local midnight", () => {
    const { start, end } = visibleRange("week", new Date(2026, 11, 3))
    expect(toDateKey(start)).toBe("2026-11-29")
    expect(toDateKey(end)).toBe("2026-12-06")
    expect(end.getHours()).toBe(0)
    expect(
      visibleRange("day", new Date(2026, 11, 3, 15)).start.getHours()
    ).toBe(0)
  })

  test("shiftAnchor moves by the view's unit", () => {
    const anchor = new Date(2026, 0, 31)
    expect(toDateKey(shiftAnchor("day", anchor, 1))).toBe("2026-02-01")
    expect(toDateKey(shiftAnchor("week", anchor, -1))).toBe("2026-01-24")
    expect(toDateKey(shiftAnchor("month", anchor, 1))).toBe("2026-02-28")
  })
})

describe("formatting", () => {
  const thursday = new Date(2026, 11, 3, 14, 5)

  test("toolbar", () => {
    expect(formatToolbarTitle("week", thursday)).toBe("Dezembro de 2026")
    expect(formatToolbarRange("day", thursday)).toBe(
      "quinta-feira, 3 de dezembro"
    )
    expect(formatToolbarRange("week", thursday)).toBe("29 nov – 5 dez")
    expect(formatToolbarRange("month", thursday)).toBe("1 – 31 de dezembro")
  })

  test("week range shows years only when they differ", () => {
    expect(formatToolbarRange("week", new Date(2026, 11, 30))).toBe(
      "27 dez 2026 – 2 jan 2027"
    )
    expect(formatToolbarRange("week", new Date(2026, 11, 9))).toBe("6 – 12 dez")
  })

  test("short labels", () => {
    expect(formatWeekdayShort(thursday)).toBe("QUI")
    expect(formatWeekdayShort(new Date(2026, 11, 6))).toBe("DOM")
    expect(formatMonthShort(thursday)).toBe("DEZ")
    expect(formatTime(thursday)).toBe("14:05")
    expect(formatHourLabel(8)).toBe("08:00")
  })

  test("duration", () => {
    expect(formatDuration(15)).toBe("15 min")
    expect(formatDuration(60)).toBe("1 h")
    expect(formatDuration(90)).toBe("1 h 30 min")
    expect(formatDuration(2880)).toBe("2 dias")
    expect(formatDuration(1440)).toBe("1 dia")
  })

  test("time zone label comes from the offset", () => {
    expect(timeZoneLabel(thursday)).toMatch(/^GMT([+-]\d{1,2}(:\d{2})?)?$/)
  })
})

describe("compact week (phone)", () => {
  const thursday = new Date(2026, 11, 3)
  const compact = { compact: true }

  test("shows three days starting at the anchor", () => {
    const days = visibleDays("week", thursday, compact)
    expect(days.map(toDateKey)).toEqual([
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
    ])
  })

  test("only the week view changes", () => {
    expect(visibleDays("day", thursday, compact)).toHaveLength(1)
    expect(visibleDays("month", thursday, compact)).toHaveLength(42)
    expect(visibleDays("week", thursday)).toHaveLength(7)
  })

  test("the range is the three days, end exclusive", () => {
    const { start, end } = visibleRange("week", thursday, compact)
    expect(toDateKey(start)).toBe("2026-12-03")
    expect(toDateKey(end)).toBe("2026-12-06")
  })

  test("steps three days at a time", () => {
    expect(toDateKey(shiftAnchor("week", thursday, 1, compact))).toBe(
      "2026-12-06"
    )
    expect(toDateKey(shiftAnchor("week", thursday, -1, compact))).toBe(
      "2026-11-30"
    )
    expect(toDateKey(shiftAnchor("week", thursday, 1))).toBe("2026-12-10")
  })

  test("the subtitle is the three days", () => {
    expect(formatToolbarRange("week", thursday, compact)).toBe("3 – 5 dez")
    expect(formatToolbarRange("week", new Date(2026, 10, 30), compact)).toBe(
      "30 nov – 2 dez"
    )
    expect(formatToolbarRange("week", new Date(2026, 11, 30), compact)).toBe(
      "30 dez 2026 – 1 jan 2027"
    )
  })

  test("short hour labels", () => {
    expect(formatHourLabelShort(9)).toBe("9h")
    expect(formatHourLabelShort(21)).toBe("21h")
  })
})
