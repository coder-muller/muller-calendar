import { describe, expect, test } from "bun:test"
import type { EventInput } from "web/calendar/types"

import {
  cleanLinks,
  moveEnd,
  moveStart,
  newEventTimes,
  toggleAllDay,
  validateEvent,
} from "./event-form-state"

const at = (day: number, hour = 0, minute = 0) =>
  new Date(2026, 11, day, hour, minute)

const base: EventInput = {
  calendarId: "c",
  title: "Reunião",
  description: "",
  allDay: false,
  links: [],
  start: at(9, 10),
  end: at(9, 11),
  recurrence: null,
}

describe("event form rules", () => {
  // Bug: a new event at 23:30 today started tomorrow at 00:00.
  test("a new event late today starts no later than 23:00", () => {
    const { start } = newEventTimes(at(9), at(9, 23, 30))
    expect(start).toEqual(at(9, 23))
  })

  // Bug: moving the start left the end behind, making a 5-hour event.
  test("moving the start keeps the duration", () => {
    const next = moveStart(base, at(9, 14))
    expect(next.end).toEqual(at(9, 15))
  })

  // Bug: an end picked before the start saved an invalid event.
  test("an end before the start pulls the start back", () => {
    const next = moveEnd(base, at(9, 8))
    expect(next.start).toEqual(at(9, 7))
    expect(validateEvent(next).time).toBeUndefined()
  })

  // Bug: turning all-day on for an event ending at midnight added a day.
  test("all-day on keeps the same days", () => {
    const next = toggleAllDay({ ...base, start: at(9, 22), end: at(10) }, true)
    expect(next.start).toEqual(at(9))
    expect(next.end).toEqual(at(10))
  })

  // Bug: an all-day end picked as its last day was saved one day short.
  test("an all-day end is its last day, inclusive", () => {
    const allDay = toggleAllDay(base, true)
    const next = moveEnd(allDay, at(11))
    expect(next.end).toEqual(at(12))
  })

  // Bug: a pasted "javascript:" link was accepted and later opened.
  test("only http(s) links pass", () => {
    expect(
      validateEvent({ ...base, links: ["javascript:alert(1)"] }).links
    ).toBeDefined()
    expect(cleanLinks([" https://a.com ", "", "https://a.com"])).toEqual([
      "https://a.com",
    ])
  })
})
