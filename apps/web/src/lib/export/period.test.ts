import { describe, expect, test } from "bun:test"

import { toDateKey } from "@/lib/calendar/dates"

import {
  checkPeriod,
  describePeriod,
  describePeriodLong,
  lastAllowedDay,
  periodBounds,
  periodDayCount,
  resolvePeriod,
  type PeriodContext,
} from "./period"
import type { ExportPeriod } from "./options"
import { inZone, NEW_YORK, SAO_PAULO } from "./test-zone"

// Saturday, December 5th 2026.
function context(patch: Partial<PeriodContext> = {}): PeriodContext {
  return {
    today: new Date(2026, 11, 5, 15, 30),
    view: "week",
    anchor: new Date(2026, 11, 3),
    compact: false,
    ...patch,
  }
}

function range(preset: Parameters<typeof resolvePeriod>[0], ctx = context()) {
  const { from, to } = resolvePeriod(preset, ctx)
  return `${from}..${to}`
}

function span(from: string, to: string): ExportPeriod {
  return { preset: "custom", from, to }
}

describe("resolvePeriod", () => {
  test("today and tomorrow are one day", () => {
    inZone(SAO_PAULO, () => {
      expect(range("today")).toBe("2026-12-05..2026-12-05")
      expect(range("tomorrow")).toBe("2026-12-06..2026-12-06")
    })
  })

  test("tomorrow crosses month and year ends", () => {
    inZone(SAO_PAULO, () => {
      const ctx = context({ today: new Date(2026, 11, 31, 23, 59) })
      expect(range("tomorrow", ctx)).toBe("2027-01-01..2027-01-01")
    })
  })

  test("weeks start on Sunday", () => {
    inZone(SAO_PAULO, () => {
      expect(range("this-week")).toBe("2026-11-29..2026-12-05")
      expect(range("next-week")).toBe("2026-12-06..2026-12-12")
      // Today being a Sunday keeps it as the first day.
      const sunday = context({ today: new Date(2026, 11, 6) })
      expect(range("this-week", sunday)).toBe("2026-12-06..2026-12-12")
    })
  })

  test("months are whole calendar months", () => {
    inZone(SAO_PAULO, () => {
      expect(range("this-month")).toBe("2026-12-01..2026-12-31")
      expect(range("next-month")).toBe("2027-01-01..2027-01-31")
      const jan31 = context({ today: new Date(2027, 0, 31) })
      expect(range("next-month", jan31)).toBe("2027-02-01..2027-02-28")
      const leap = context({ today: new Date(2028, 0, 31) })
      expect(range("next-month", leap)).toBe("2028-02-01..2028-02-29")
    })
  })

  test("next-N starts today, inclusive", () => {
    inZone(SAO_PAULO, () => {
      expect(range("next-7")).toBe("2026-12-05..2026-12-11")
      expect(range("next-30")).toBe("2026-12-05..2027-01-03")
      expect(range("next-90")).toBe("2026-12-05..2027-03-04")
    })
  })

  test("this-year is January 1st to December 31st", () => {
    inZone(SAO_PAULO, () => {
      expect(range("this-year")).toBe("2026-01-01..2026-12-31")
    })
  })

  test("view follows the screen: day, week, compact week, month", () => {
    inZone(SAO_PAULO, () => {
      expect(range("view", context({ view: "day" }))).toBe(
        "2026-12-03..2026-12-03"
      )
      expect(range("view", context({ view: "week" }))).toBe(
        "2026-11-29..2026-12-05"
      )
      expect(range("view", context({ view: "week", compact: true }))).toBe(
        "2026-12-03..2026-12-05"
      )
      // The month itself, not the six-week grid around it.
      expect(range("view", context({ view: "month" }))).toBe(
        "2026-12-01..2026-12-31"
      )
    })
  })

  test("view follows a period dragged in the mini month", () => {
    inZone(SAO_PAULO, () => {
      // Four days from the anchor.
      expect(range("view", context({ view: "days", count: 4 }))).toBe(
        "2026-12-03..2026-12-06"
      )
      // Three whole weeks from the anchor's Sunday.
      expect(range("view", context({ view: "weeks", count: 3 }))).toBe(
        "2026-11-29..2026-12-19"
      )
    })
  })

  test("custom keeps the typed days, or falls back to the view", () => {
    inZone(SAO_PAULO, () => {
      expect(
        resolvePeriod("custom", context(), {
          from: "2026-02-30",
          to: "2026-01-01",
        })
      ).toEqual({ preset: "custom", from: "2026-02-30", to: "2026-01-01" })
      expect(resolvePeriod("custom", context())).toEqual({
        preset: "custom",
        from: "2026-11-29",
        to: "2026-12-05",
      })
    })
  })

  test("keeps the preset it was asked for", () => {
    expect(resolvePeriod("next-7", context()).preset).toBe("next-7")
    expect(resolvePeriod("view", context()).preset).toBe("view")
  })

  test("days are calendar days across a DST change", () => {
    inZone(NEW_YORK, () => {
      // Sunday March 8th 2026 is the 23-hour day.
      const ctx = context({ today: new Date(2026, 2, 6, 12) })
      expect(range("next-7", ctx)).toBe("2026-03-06..2026-03-12")
      expect(range("next-week", ctx)).toBe("2026-03-08..2026-03-14")
      expect(range("this-month", ctx)).toBe("2026-03-01..2026-03-31")
    })
  })
})

describe("checkPeriod", () => {
  test("a single day is fine", () => {
    expect(checkPeriod("2026-12-05", "2026-12-05")).toBe("ok")
  })

  test("invalid keys", () => {
    expect(checkPeriod("2026-02-30", "2026-03-01")).toBe("invalid")
    expect(checkPeriod("2026-03-01", "2026-13-01")).toBe("invalid")
    expect(checkPeriod("", "2026-03-01")).toBe("invalid")
    expect(checkPeriod("2026-3-1", "2026-03-01")).toBe("invalid")
    expect(checkPeriod("2027-02-29", "2027-03-01")).toBe("invalid")
  })

  test("reversed", () => {
    expect(checkPeriod("2026-12-05", "2026-12-04")).toBe("reversed")
    expect(checkPeriod("2027-01-01", "2026-12-31")).toBe("reversed")
  })

  test("at most one year, ends exclusive of the same day next year", () => {
    expect(checkPeriod("2026-03-01", "2027-02-28")).toBe("ok")
    expect(checkPeriod("2026-03-01", "2027-03-01")).toBe("too-long")
    expect(checkPeriod("2026-01-01", "2026-12-31")).toBe("ok")
    expect(checkPeriod("2026-01-01", "2027-01-01")).toBe("too-long")
  })

  test("a leap year of 366 days is accepted, one more is not", () => {
    expect(checkPeriod("2028-01-01", "2028-12-31")).toBe("ok")
    expect(checkPeriod("2028-01-01", "2029-01-01")).toBe("too-long")
    // Crossing a Feb 29 from a non-leap start: 365 days, fine.
    expect(checkPeriod("2027-03-01", "2028-02-29")).toBe("ok")
    expect(checkPeriod("2027-03-01", "2028-03-01")).toBe("too-long")
  })

  test("starting on Feb 29 lands on Feb 28 a year later", () => {
    expect(checkPeriod("2028-02-29", "2029-02-27")).toBe("ok")
    expect(checkPeriod("2028-02-29", "2029-02-28")).toBe("too-long")
  })

  test("the first of the bounds is the first invalid day", () => {
    for (const from of [
      "2026-03-01",
      "2028-02-29",
      "2026-12-31",
      "2028-01-01",
    ]) {
      const last = lastAllowedDay(from)
      expect(checkPeriod(from, last)).toBe("ok")
      const next = new Date(
        Number(last.slice(0, 4)),
        Number(last.slice(5, 7)) - 1,
        Number(last.slice(8, 10)) + 1
      )
      expect(checkPeriod(from, toDateKey(next))).toBe("too-long")
    }
  })
})

describe("lastAllowedDay", () => {
  test("is the day before the same day next year", () => {
    expect(lastAllowedDay("2026-03-01")).toBe("2027-02-28")
    expect(lastAllowedDay("2026-01-01")).toBe("2026-12-31")
    expect(lastAllowedDay("2028-01-01")).toBe("2028-12-31")
    expect(lastAllowedDay("2028-02-29")).toBe("2029-02-27")
  })

  test("an invalid start is returned as it is", () => {
    expect(lastAllowedDay("nope")).toBe("nope")
  })
})

describe("periodBounds and periodDayCount", () => {
  test("end is local midnight after the last day", () => {
    inZone(SAO_PAULO, () => {
      const { start, end } = periodBounds(span("2026-12-01", "2026-12-31"))
      expect(start).toEqual(new Date(2026, 11, 1))
      expect(end).toEqual(new Date(2027, 0, 1))
      expect(periodDayCount(span("2026-12-01", "2026-12-31"))).toBe(31)
    })
  })

  test("a single day", () => {
    inZone(SAO_PAULO, () => {
      const { start, end } = periodBounds(span("2026-12-05", "2026-12-05"))
      expect(end.getTime() - start.getTime()).toBe(86_400_000)
      expect(periodDayCount(span("2026-12-05", "2026-12-05"))).toBe(1)
    })
  })

  test("DST days keep midnights and whole counts", () => {
    inZone(NEW_YORK, () => {
      const spring = periodBounds(span("2026-03-08", "2026-03-08"))
      expect(spring.end.getTime() - spring.start.getTime()).toBe(23 * 3_600_000)
      expect(spring.end.getHours()).toBe(0)
      expect(periodDayCount(span("2026-03-08", "2026-03-08"))).toBe(1)

      const fall = periodBounds(span("2026-11-01", "2026-11-01"))
      expect(fall.end.getTime() - fall.start.getTime()).toBe(25 * 3_600_000)
      expect(periodDayCount(span("2026-11-01", "2026-11-01"))).toBe(1)

      expect(periodDayCount(span("2026-03-01", "2026-04-01"))).toBe(32)
      expect(periodDayCount(span("2026-01-01", "2026-12-31"))).toBe(365)
      expect(periodDayCount(span("2028-01-01", "2028-12-31"))).toBe(366)
    })
  })

  test("throws on an invalid key instead of guessing", () => {
    expect(() => periodBounds(span("2026-02-30", "2026-03-01"))).toThrow()
  })
})

describe("describePeriod", () => {
  test("a single day", () => {
    expect(describePeriod(span("2026-12-05", "2026-12-05"))).toBe(
      "5 de dez. de 2026"
    )
  })

  test("same month", () => {
    expect(describePeriod(span("2026-12-01", "2026-12-31"))).toBe(
      "1 a 31 de dez. de 2026"
    )
  })

  test("same year, different months", () => {
    expect(describePeriod(span("2026-11-30", "2026-12-06"))).toBe(
      "30 de nov. a 6 de dez. de 2026"
    )
  })

  test("different years", () => {
    expect(describePeriod(span("2026-12-28", "2027-01-03"))).toBe(
      "28 de dez. de 2026 a 3 de jan. de 2027"
    )
  })

  test("long names", () => {
    expect(describePeriodLong(span("2026-12-01", "2026-12-31"))).toBe(
      "1 a 31 de dezembro de 2026"
    )
    expect(describePeriodLong(span("2026-12-05", "2026-12-05"))).toBe(
      "5 de dezembro de 2026"
    )
    expect(describePeriodLong(span("2026-11-30", "2026-12-06"))).toBe(
      "30 de novembro a 6 de dezembro de 2026"
    )
    expect(describePeriodLong(span("2026-12-28", "2027-01-03"))).toBe(
      "28 de dezembro de 2026 a 3 de janeiro de 2027"
    )
  })
})
