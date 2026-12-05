import { describe, expect, test } from "bun:test"

import {
  addDays,
  clampCount,
  isRangeView,
  MAX_RANGE_DAYS,
  MAX_RANGE_WEEKS,
  selectionFromRange,
  spanLabel,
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
    // A run of weeks from Sunday 29 Nov is mostly December.
    expect(
      formatToolbarTitle("weeks", new Date(2026, 10, 29), { count: 4 })
    ).toBe("Dezembro de 2026")
    expect(
      formatToolbarTitle("days", new Date(2026, 10, 30), { count: 3 })
    ).toBe("Dezembro de 2026")
    expect(
      formatToolbarTitle("days", new Date(2026, 10, 28), { count: 2 })
    ).toBe("Novembro de 2026")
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

const keys = (days: Date[]) => days.map(toDateKey)

describe("days view (custom period of N days)", () => {
  const thursday = new Date(2026, 11, 3)

  test("N consecutive days starting at the anchor", () => {
    expect(keys(visibleDays("days", thursday, { count: 3 }))).toEqual([
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
    ])
    expect(
      visibleDays("days", new Date(2026, 11, 3, 17), { count: 5 })
    ).toHaveLength(5)
    expect(
      visibleDays("days", new Date(2026, 11, 3, 17), {
        count: 5,
      })[0]?.getHours()
    ).toBe(0)
  })

  test("count is clamped and defaults to 2", () => {
    expect(visibleDays("days", thursday)).toHaveLength(2)
    expect(visibleDays("days", thursday, { count: 1 })).toHaveLength(2)
    expect(visibleDays("days", thursday, { count: 0 })).toHaveLength(2)
    expect(visibleDays("days", thursday, { count: 99 })).toHaveLength(
      MAX_RANGE_DAYS
    )
  })

  test("compact does not change it", () => {
    expect(
      visibleDays("days", thursday, { compact: true, count: 4 })
    ).toHaveLength(4)
  })

  test("crosses month and year boundaries", () => {
    expect(
      keys(visibleDays("days", new Date(2026, 11, 30), { count: 4 }))
    ).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"])
  })

  test("steps over DST changes by calendar days", () => {
    for (const start of [
      new Date(2026, 2, 6),
      new Date(2026, 9, 31),
      new Date(2026, 10, 1),
    ]) {
      const days = visibleDays("days", start, { count: 5 })
      expect(keys(days)).toEqual(
        Array.from({ length: 5 }, (_, i) =>
          toDateKey(
            new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
          )
        )
      )
      expect(days.every((day) => day.getHours() === 0)).toBe(true)
    }
  })

  test("range end is exclusive", () => {
    const { start, end } = visibleRange("days", thursday, { count: 3 })
    expect(toDateKey(start)).toBe("2026-12-03")
    expect(toDateKey(end)).toBe("2026-12-06")
  })

  test("shiftAnchor steps by count days", () => {
    expect(toDateKey(shiftAnchor("days", thursday, 1, { count: 4 }))).toBe(
      "2026-12-07"
    )
    expect(toDateKey(shiftAnchor("days", thursday, -1, { count: 4 }))).toBe(
      "2026-11-29"
    )
    expect(toDateKey(shiftAnchor("days", thursday, 1))).toBe("2026-12-05")
    expect(
      toDateKey(shiftAnchor("days", new Date(2026, 11, 30), 1, { count: 3 }))
    ).toBe("2027-01-02")
  })

  test("toolbar range", () => {
    expect(
      formatToolbarRange("days", new Date(2026, 10, 9), { count: 5 })
    ).toBe("9 – 13 nov")
    expect(
      formatToolbarRange("days", new Date(2026, 10, 29), { count: 7 })
    ).toBe("29 nov – 5 dez")
    expect(
      formatToolbarRange("days", new Date(2026, 11, 28), { count: 7 })
    ).toBe("28 dez 2026 – 3 jan 2027")
  })
})

describe("weeks view (custom period of N weeks)", () => {
  const thursday = new Date(2026, 11, 3)

  test("whole weeks from the anchor's Sunday", () => {
    const days = visibleDays("weeks", thursday, { count: 2 })
    expect(days).toHaveLength(14)
    expect(toDateKey(days[0])).toBe("2026-11-29")
    expect(toDateKey(days[13])).toBe("2026-12-12")
    expect(days[0]?.getDay()).toBe(0)
  })

  test("count is clamped and defaults to 2", () => {
    expect(visibleDays("weeks", thursday)).toHaveLength(14)
    expect(visibleDays("weeks", thursday, { count: 1 })).toHaveLength(14)
    expect(visibleDays("weeks", thursday, { count: 3 })).toHaveLength(21)
    expect(visibleDays("weeks", thursday, { count: 50 })).toHaveLength(
      MAX_RANGE_WEEKS * 7
    )
  })

  test("range end is exclusive and DST does not skew it", () => {
    const { start, end } = visibleRange("weeks", new Date(2026, 2, 5), {
      count: 3,
    })
    expect(toDateKey(start)).toBe("2026-03-01")
    expect(toDateKey(end)).toBe("2026-03-22")
    expect(end.getHours()).toBe(0)
    const fall = visibleRange("weeks", new Date(2026, 10, 1), { count: 2 })
    expect(toDateKey(fall.end)).toBe("2026-11-15")
  })

  test("shiftAnchor steps by count weeks", () => {
    expect(toDateKey(shiftAnchor("weeks", thursday, 1, { count: 3 }))).toBe(
      "2026-12-24"
    )
    expect(toDateKey(shiftAnchor("weeks", thursday, -1, { count: 2 }))).toBe(
      "2026-11-19"
    )
    expect(toDateKey(shiftAnchor("weeks", thursday, 1))).toBe("2026-12-17")
  })

  test("toolbar range", () => {
    expect(formatToolbarRange("weeks", thursday, { count: 2 })).toBe(
      "29 nov – 12 dez"
    )
    expect(
      formatToolbarRange("weeks", new Date(2026, 11, 30), { count: 2 })
    ).toBe("27 dez 2026 – 9 jan 2027")
    expect(
      formatToolbarRange("weeks", new Date(2026, 5, 10), { count: 2 })
    ).toBe("7 – 20 jun")
  })
})

describe("span helpers", () => {
  test("spanLabel", () => {
    expect(spanLabel("day")).toBe("Dia")
    expect(spanLabel("week")).toBe("Semana")
    expect(spanLabel("month")).toBe("Mês")
    expect(spanLabel("days", 3)).toBe("3 dias")
    expect(spanLabel("weeks", 4)).toBe("4 semanas")
    expect(spanLabel("days", 40)).toBe("7 dias")
    expect(spanLabel("weeks", 40)).toBe("6 semanas")
    expect(spanLabel("weeks")).toBe("2 semanas")
  })

  test("isRangeView and clampCount", () => {
    expect(isRangeView("days")).toBe(true)
    expect(isRangeView("weeks")).toBe(true)
    expect(isRangeView("week")).toBe(false)
    expect(clampCount("days", 1)).toBe(2)
    expect(clampCount("days", 9)).toBe(7)
    expect(clampCount("weeks", 9)).toBe(6)
    expect(clampCount("weeks", 3.7)).toBe(3)
  })
})

const d = (month: number, day: number, year = 2026) =>
  new Date(year, month - 1, day)

describe("selectionFromRange", () => {
  test("a single day is the day view", () => {
    const s = selectionFromRange(d(12, 3), d(12, 3))
    expect(s.view).toBe("day")
    expect(toDateKey(s.date)).toBe("2026-12-03")
    expect(s.count).toBeUndefined()
  })

  test("order does not matter", () => {
    const s = selectionFromRange(d(12, 5), d(12, 3))
    expect(s.view).toBe("days")
    expect(toDateKey(s.date)).toBe("2026-12-03")
    expect(s.count).toBe(3)
  })

  test("Sunday to Saturday is the week view", () => {
    const s = selectionFromRange(d(11, 29), d(12, 5))
    expect(s.view).toBe("week")
    expect(toDateKey(s.date)).toBe("2026-11-29")
  })

  test("Monday to Sunday is 7 days", () => {
    expect(selectionFromRange(d(11, 30), d(12, 6))).toMatchObject({
      view: "days",
      count: 7,
    })
  })

  test("compact: Sunday to Saturday is 7 days, three days is the week", () => {
    expect(
      selectionFromRange(d(11, 29), d(12, 5), { compact: true })
    ).toMatchObject({
      view: "days",
      count: 7,
    })
    const three = selectionFromRange(d(12, 3), d(12, 5), { compact: true })
    expect(three.view).toBe("week")
    expect(toDateKey(three.date)).toBe("2026-12-03")
    expect(selectionFromRange(d(12, 3), d(12, 5)).view).toBe("days")
    expect(
      selectionFromRange(d(12, 3), d(12, 6), { compact: true })
    ).toMatchObject({
      view: "days",
      count: 4,
    })
  })

  test("5 days across a row break", () => {
    const s = selectionFromRange(d(12, 4), d(12, 8))
    expect(s.view).toBe("days")
    expect(toDateKey(s.date)).toBe("2026-12-04")
    expect(s.count).toBe(5)
  })

  test("8 days are 2 whole weeks starting at the first week", () => {
    const s = selectionFromRange(d(12, 3), d(12, 10))
    expect(s.view).toBe("weeks")
    expect(toDateKey(s.date)).toBe("2026-11-29")
    expect(s.count).toBe(2)
  })

  test("20 days", () => {
    // Thu 12/3 -> Tue 12/22: weeks of 11/29, 12/6, 12/13, 12/20.
    expect(selectionFromRange(d(12, 3), d(12, 22))).toMatchObject({
      view: "weeks",
      count: 4,
    })
  })

  test("60 days clamp to 6 weeks, keeping the first ones", () => {
    const s = selectionFromRange(d(12, 3), d(2, 1, 2027))
    expect(s.view).toBe("weeks")
    expect(s.count).toBe(6)
    expect(toDateKey(s.date)).toBe("2026-11-29")
  })

  test("across the year end", () => {
    const s = selectionFromRange(d(12, 29), d(1, 2, 2027))
    expect(s.view).toBe("days")
    expect(s.count).toBe(5)
    const long = selectionFromRange(d(12, 29), d(1, 10, 2027))
    expect(long.view).toBe("weeks")
    expect(toDateKey(long.date)).toBe("2026-12-27")
    expect(long.count).toBe(3)
  })

  test("DST does not change the day count", () => {
    expect(selectionFromRange(d(3, 6), d(3, 10))).toMatchObject({
      view: "days",
      count: 5,
    })
    expect(selectionFromRange(d(10, 30), d(11, 3))).toMatchObject({
      view: "days",
      count: 5,
    })
  })
})
