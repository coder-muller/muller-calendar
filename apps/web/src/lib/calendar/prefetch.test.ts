import { describe, expect, test } from "bun:test"

import { initialEventRanges } from "@/lib/calendar/prefetch"

const TODAY = new Date(2026, 11, 9) // Wednesday

const days = (range: { start: Date; end: Date }) =>
  Math.round((range.end.getTime() - range.start.getTime()) / 86_400_000)

describe("initialEventRanges", () => {
  test("defaults to this week, plus the mini month", () => {
    const [view, month] = initialEventRanges({}, TODAY, false)
    expect(view.start).toEqual(new Date(2026, 11, 6))
    expect(days(view)).toBe(7)
    expect(days(month)).toBe(42)
  })

  test("the phone's week is three days from the anchor", () => {
    const [view] = initialEventRanges({}, TODAY, true)
    expect(view.start).toEqual(TODAY)
    expect(days(view)).toBe(3)
  })

  test("follows view, date and count of the URL; ignores invalid values", () => {
    const [day] = initialEventRanges(
      { view: "day", date: "2026-01-15" },
      TODAY,
      false
    )
    expect(day.start).toEqual(new Date(2026, 0, 15))
    expect(days(day)).toBe(1)

    const [weeks] = initialEventRanges(
      { view: "weeks", count: "3" },
      TODAY,
      false
    )
    expect(days(weeks)).toBe(21)

    const [broken] = initialEventRanges(
      { view: "weeks", date: "2026-02-31" },
      TODAY,
      false
    )
    expect(days(broken)).toBe(7)
    expect(broken.start).toEqual(new Date(2026, 11, 6))
  })
})
