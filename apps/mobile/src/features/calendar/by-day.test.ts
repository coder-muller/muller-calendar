import { describe, expect, test } from "bun:test"

import { eventsByDay } from "./by-day"

const at = (day: number, hour = 0) => new Date(2026, 11, day, hour)

describe("eventsByDay", () => {
  // Bug: an event ending at midnight showed a dot on the following day.
  test("an event ending exactly at midnight stays off the next day", () => {
    const map = eventsByDay([{ start: at(9, 22), end: at(10) }])
    expect([...map.keys()]).toEqual(["2026-12-09"])
  })

  // Bug: an all-day event (local midnight to next midnight) landed on two days.
  test("an all-day event covers only its own day", () => {
    const map = eventsByDay([{ start: at(9), end: at(10) }])
    expect([...map.keys()]).toEqual(["2026-12-09"])
  })

  // Bug: an event crossing midnight was missing from the day it ends on.
  test("an event crossing midnight is listed on both days", () => {
    const map = eventsByDay([{ start: at(9, 23), end: at(10, 1) }])
    expect([...map.keys()]).toEqual(["2026-12-09", "2026-12-10"])
  })

  // Bug: a zero-length event (a deadline) vanished from every day.
  test("a zero-length event counts on its start day", () => {
    const map = eventsByDay([{ start: at(9, 18), end: at(9, 18) }])
    expect([...map.keys()]).toEqual(["2026-12-09"])
  })
})
