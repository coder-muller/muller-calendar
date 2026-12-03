import { describe, expect, test } from "bun:test"

import {
  checkRange,
  formatDateOnly,
  paddedRange,
  parseDateOnly,
  resolveEventTimes,
  serializeEventTimes,
  utcDayWindow,
} from "./time"

describe("parseDateOnly", () => {
  test("reads a real day as UTC midnight", () => {
    expect(parseDateOnly("2026-03-08")?.toISOString()).toBe(
      "2026-03-08T00:00:00.000Z"
    )
  })

  test("rejects days that do not exist and other shapes", () => {
    expect(parseDateOnly("2026-02-30")).toBeNull()
    expect(parseDateOnly("2026-13-01")).toBeNull()
    expect(parseDateOnly("2026-3-8")).toBeNull()
    expect(parseDateOnly("2026-03-08T00:00:00Z")).toBeNull()
  })

  test("accepts Feb 29 only in leap years", () => {
    expect(parseDateOnly("2028-02-29")).not.toBeNull()
    expect(parseDateOnly("2026-02-29")).toBeNull()
  })

  test("round-trips with formatDateOnly", () => {
    const date = parseDateOnly("2026-12-31")
    expect(date && formatDateOnly(date)).toBe("2026-12-31")
  })
})

describe("resolveEventTimes", () => {
  test("a timed event keeps its instants", () => {
    const result = resolveEventTimes({
      allDay: false,
      start: "2026-05-01T12:00:00.000Z",
      end: "2026-05-01T13:30:00-03:00",
    })
    expect(result).toEqual({
      ok: true,
      startsAt: new Date("2026-05-01T12:00:00.000Z"),
      endsAt: new Date("2026-05-01T16:30:00.000Z"),
    })
  })

  test("an all-day event ends at UTC midnight after its last day", () => {
    expect(
      resolveEventTimes({
        allDay: true,
        start: "2026-05-01",
        end: "2026-05-03",
      })
    ).toEqual({
      ok: true,
      startsAt: new Date("2026-05-01T00:00:00.000Z"),
      endsAt: new Date("2026-05-04T00:00:00.000Z"),
    })
  })

  test("a one-day all-day event is allowed (end equals start)", () => {
    const result = resolveEventTimes({
      allDay: true,
      start: "2026-05-01",
      end: "2026-05-01",
    })
    expect(result.ok).toBe(true)
  })

  test("rejects an end before the start", () => {
    expect(
      resolveEventTimes({
        allDay: true,
        start: "2026-05-02",
        end: "2026-05-01",
      })
    ).toEqual({ ok: false, reason: "INVALID_TIME" })
  })

  test("rejects a timed event that ends when it starts", () => {
    expect(
      resolveEventTimes({
        allDay: false,
        start: "2026-05-01T10:00:00Z",
        end: "2026-05-01T10:00:00Z",
      })
    ).toEqual({ ok: false, reason: "INVALID_TIME" })
  })

  test("rejects garbage", () => {
    expect(
      resolveEventTimes({ allDay: false, start: "nope", end: "nope" })
    ).toEqual({ ok: false, reason: "INVALID_TIME" })
    expect(
      resolveEventTimes({
        allDay: true,
        start: "2026-02-30",
        end: "2026-03-01",
      })
    ).toEqual({ ok: false, reason: "INVALID_TIME" })
  })

  test("caps the duration", () => {
    expect(
      resolveEventTimes({
        allDay: true,
        start: "2026-01-01",
        end: "2027-01-01",
      }).ok
    ).toBe(true) // 366 days
    expect(
      resolveEventTimes({
        allDay: true,
        start: "2026-01-01",
        end: "2027-01-02",
      })
    ).toEqual({ ok: false, reason: "EVENT_TOO_LONG" })
  })
})

describe("serializeEventTimes", () => {
  test("gives back what resolveEventTimes accepted", () => {
    const input = { allDay: true, start: "2026-05-01", end: "2026-05-03" }
    const result = resolveEventTimes(input)
    if (!result.ok) throw new Error("expected ok")
    expect(serializeEventTimes({ allDay: true, ...result })).toEqual({
      start: "2026-05-01",
      end: "2026-05-03",
    })
  })

  test("timed events come back as ISO instants", () => {
    expect(
      serializeEventTimes({
        allDay: false,
        startsAt: new Date("2026-05-01T12:00:00Z"),
        endsAt: new Date("2026-05-01T13:00:00Z"),
      })
    ).toEqual({
      start: "2026-05-01T12:00:00.000Z",
      end: "2026-05-01T13:00:00.000Z",
    })
  })
})

describe("ranges", () => {
  const from = new Date("2026-05-01T00:00:00Z")

  test("pads a day on each side", () => {
    const padded = paddedRange(from, new Date("2026-05-10T00:00:00Z"))
    expect(padded.startsAt.toISOString()).toBe("2026-04-30T00:00:00.000Z")
    expect(padded.endsAt.toISOString()).toBe("2026-05-11T00:00:00.000Z")
  })

  test("checks order and width", () => {
    expect(checkRange(from, new Date("2026-05-10T00:00:00Z"), 62)).toBe("OK")
    expect(checkRange(from, from, 62)).toBe("INVALID_RANGE")
    expect(checkRange(from, new Date(Number.NaN), 62)).toBe("INVALID_RANGE")
    expect(checkRange(from, new Date("2026-08-01T00:00:00Z"), 62)).toBe(
      "RANGE_TOO_LARGE"
    )
  })
})

describe("utcDayWindow", () => {
  test("keeps a midnight-aligned window as is", () => {
    expect(
      utcDayWindow({
        startsAt: new Date("2026-04-30T00:00:00Z"),
        endsAt: new Date("2026-05-11T00:00:00Z"),
      })
    ).toEqual({ firstDay: "2026-04-30", endDay: "2026-05-11" })
  })

  test("includes the day a window ends in", () => {
    expect(
      utcDayWindow({
        startsAt: new Date("2026-04-30T13:00:00Z"),
        endsAt: new Date("2026-05-10T00:00:01Z"),
      })
    ).toEqual({ firstDay: "2026-04-30", endDay: "2026-05-11" })
  })
})
