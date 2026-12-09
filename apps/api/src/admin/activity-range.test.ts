import { describe, expect, test } from "bun:test"

import {
  activityWindow,
  isTimeZone,
  kindOfDomain,
  zonedTime,
} from "./activity-range"

const SP = "America/Sao_Paulo"
const NY = "America/New_York"
const HOUR = 60 * 60 * 1000
const iso = (ms: number) => new Date(ms).toISOString()

describe("activity windows", () => {
  // 9 Dec 2026, 14:30 in São Paulo (UTC−3).
  const now = Date.parse("2026-12-09T17:30:00Z")

  test("today starts at the admin's midnight, not UTC's", () => {
    const window = activityWindow("today", now, SP)
    expect(iso(window.starts[0])).toBe("2026-12-09T03:00:00.000Z")
    expect(window.starts).toHaveLength(24)
    expect(iso(window.end)).toBe("2026-12-10T03:00:00.000Z")
  })

  test("a day that loses an hour to daylight saving has 23 hourly buckets", () => {
    // 8 Mar 2026: New York jumps from 2h to 3h.
    const window = activityWindow(
      "today",
      Date.parse("2026-03-08T18:00:00Z"),
      NY
    )
    expect(window.starts).toHaveLength(23)
    expect(window.end - window.starts[0]).toBe(23 * HOUR)
  })

  test("daily buckets stay on local midnight across daylight saving", () => {
    const window = activityWindow("30d", Date.parse("2026-03-20T15:00:00Z"), NY)
    const hours = window.starts.map((start) =>
      Number(
        new Intl.DateTimeFormat("en-US", {
          timeZone: NY,
          hour: "numeric",
          hourCycle: "h23",
        }).format(start)
      )
    )
    expect(new Set(hours)).toEqual(new Set([0]))
  })

  test("this month spans every day of it, the month before every day of that one", () => {
    const window = activityWindow(
      "month",
      Date.parse("2026-03-10T15:00:00Z"),
      SP
    )
    expect(window.starts).toHaveLength(31)
    expect(window.previousStarts).toHaveLength(28)
    expect(iso(window.starts[0])).toBe("2026-03-01T03:00:00.000Z")
    expect(iso(window.end)).toBe("2026-04-01T03:00:00.000Z")
  })

  test("last month in January is December of the year before", () => {
    const window = activityWindow(
      "last-month",
      Date.parse("2026-01-15T15:00:00Z"),
      SP
    )
    expect(iso(window.starts[0])).toBe("2025-12-01T03:00:00.000Z")
    expect(iso(window.end)).toBe("2026-01-01T03:00:00.000Z")
    expect(iso(window.previousStarts[0])).toBe("2025-11-01T03:00:00.000Z")
  })

  test("the year is weeks from 1 January, the last one cut at the year's end", () => {
    const window = activityWindow("year", now, SP)
    expect(window.unit).toBe("week")
    expect(window.starts).toHaveLength(53)
    expect(iso(window.starts[0])).toBe("2026-01-01T03:00:00.000Z")
    expect(iso(window.end)).toBe("2027-01-01T03:00:00.000Z")
  })

  test("rolling ranges end with the bucket that holds now", () => {
    const hours = activityWindow("24h", now, SP)
    expect(iso(hours.end)).toBe("2026-12-09T18:00:00.000Z")
    expect(hours.starts).toHaveLength(24)
    const week = activityWindow("7d", now, SP)
    // 14:30 local is in the 12h–18h bucket.
    expect(iso(week.end)).toBe("2026-12-09T21:00:00.000Z")
    expect(week.starts).toHaveLength(28)
  })

  // The SQL counts with width_bucket over the bounds before + now + end;
  // bounds out of order would count entries in the wrong bucket.
  test("the bounds of both periods are strictly increasing", () => {
    for (const range of [
      "today",
      "24h",
      "7d",
      "30d",
      "90d",
      "month",
      "last-month",
      "year",
    ] as const) {
      const window = activityWindow(range, now, SP)
      const bounds = [...window.previousStarts, ...window.starts, window.end]
      for (let i = 1; i < bounds.length; i++) {
        expect(bounds[i]).toBeGreaterThan(bounds[i - 1])
      }
    }
  })
})

describe("time zones", () => {
  test("accepts IANA names and rejects anything else", () => {
    expect(isTimeZone("America/Sao_Paulo")).toBe(true)
    expect(isTimeZone("UTC")).toBe(true)
    expect(isTimeZone("Mars/Olympus")).toBe(false)
    expect(isTimeZone("'; drop table users; --")).toBe(false)
    expect(isTimeZone("x".repeat(80))).toBe(false)
    expect(isTimeZone(42)).toBe(false)
  })

  test("a wall time maps to the right instant", () => {
    expect(iso(zonedTime(SP, 2026, 11, 9, 14))).toBe("2026-12-09T17:00:00.000Z")
    // Day 0 rolls back to the last day of the month before.
    expect(iso(zonedTime(SP, 2026, 2, 0))).toBe("2026-02-28T03:00:00.000Z")
  })
})

describe("kinds", () => {
  test("audit domains fold into what the chart counts", () => {
    expect(kindOfDomain("event")).toBe("events")
    expect(kindOfDomain("holidays")).toBe("calendars")
    expect(kindOfDomain("invitation")).toBe("members")
    expect(kindOfDomain("role")).toBe("members")
    expect(kindOfDomain("whatever")).toBe("spaces")
  })
})
