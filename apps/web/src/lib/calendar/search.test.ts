import { describe, expect, test } from "bun:test"

import { parseCalendarSearch } from "./search"

describe("parseCalendarSearch", () => {
  test("empty search stays empty", () => {
    expect(parseCalendarSearch({})).toEqual({})
  })

  test("an unknown view is dropped", () => {
    expect(parseCalendarSearch({ view: "foo" })).toEqual({})
    expect(parseCalendarSearch({ view: "foo", count: 3 })).toEqual({})
  })

  test("days and weeks need a count", () => {
    expect(parseCalendarSearch({ view: "days" })).toEqual({})
    expect(parseCalendarSearch({ view: "weeks" })).toEqual({})
    expect(parseCalendarSearch({ view: "days", date: "2026-12-10" })).toEqual({
      date: "2026-12-10",
    })
  })

  test("count out of range drops view and count", () => {
    expect(
      parseCalendarSearch({ view: "days", count: 9, date: "2026-12-10" })
    ).toEqual({ date: "2026-12-10" })
    expect(parseCalendarSearch({ view: "days", count: 8 })).toEqual({})
    expect(parseCalendarSearch({ view: "days", count: 1 })).toEqual({})
    expect(parseCalendarSearch({ view: "weeks", count: 7 })).toEqual({})
  })

  test("count that is not an integer drops view and count", () => {
    expect(parseCalendarSearch({ view: "days", count: "abc" })).toEqual({})
    expect(parseCalendarSearch({ view: "days", count: 3.5 })).toEqual({})
    expect(parseCalendarSearch({ view: "days", count: "" })).toEqual({})
    expect(parseCalendarSearch({ view: "days", count: null })).toEqual({})
  })

  test("count accepts numbers and numeric strings", () => {
    expect(parseCalendarSearch({ view: "days", count: "3" })).toEqual({
      view: "days",
      count: 3,
    })
    expect(parseCalendarSearch({ view: "days", count: 7 })).toEqual({
      view: "days",
      count: 7,
    })
    expect(parseCalendarSearch({ view: "weeks", count: 6 })).toEqual({
      view: "weeks",
      count: 6,
    })
    expect(parseCalendarSearch({ view: "weeks", count: "2" })).toEqual({
      view: "weeks",
      count: 2,
    })
  })

  test("count is dropped for the other views", () => {
    expect(parseCalendarSearch({ view: "month", count: 3 })).toEqual({
      view: "month",
    })
    expect(parseCalendarSearch({ view: "week", count: "4" })).toEqual({
      view: "week",
    })
    expect(parseCalendarSearch({ view: "day", count: 2 })).toEqual({
      view: "day",
    })
  })

  test("an invalid date is dropped on its own", () => {
    expect(parseCalendarSearch({ view: "month", date: "2026-02-31" })).toEqual({
      view: "month",
    })
    expect(parseCalendarSearch({ date: "hoje" })).toEqual({})
  })

  test("a fully valid search passes through", () => {
    expect(
      parseCalendarSearch({ view: "weeks", count: 3, date: "2026-12-10" })
    ).toEqual({ view: "weeks", count: 3, date: "2026-12-10" })
  })

  test("non-string values are dropped", () => {
    expect(parseCalendarSearch({ view: 1, date: 20261210 })).toEqual({})
    expect(parseCalendarSearch({ view: "days", count: "Infinity" })).toEqual({})
    expect(parseCalendarSearch({ view: "days", count: " 4 " })).toEqual({
      view: "days",
      count: 4,
    })
  })
})
