import { describe, expect, test } from "bun:test"
import type { RecurrenceRule } from "api/calendar-recurrence"

import {
  parseEvent,
  serializeEventInput,
  toEventInput,
  type WireEvent,
} from "@/lib/calendar/types"

const RULE: RecurrenceRule = {
  freq: "weekly",
  interval: 1,
  byWeekday: [3],
  ends: { kind: "never" },
}

const WIRE: WireEvent = {
  id: "series~1",
  eventId: "series",
  calendarId: "cal",
  title: "Aula",
  description: null,
  allDay: false,
  links: [],
  start: "2026-12-02T13:00:00.000Z",
  end: "2026-12-02T14:00:00.000Z",
  createdBy: null,
  canEdit: true,
  canDelete: true,
  series: {
    id: "series",
    rule: RULE,
    timeZone: "America/Sao_Paulo",
    occurrence: "2026-12-02T13:00:00.000Z",
    isFirst: true,
    isOverride: false,
  },
}

describe("parseEvent", () => {
  test("turns the occurrence token into a date and keeps both ids", () => {
    const event = parseEvent(WIRE)
    expect(event.id).toBe("series~1")
    expect(event.eventId).toBe("series")
    expect(event.series?.occurrence).toEqual(new Date("2026-12-02T13:00:00Z"))
    expect(event.series?.rule).toEqual(RULE)
  })

  test("a single event has no series", () => {
    const event = parseEvent({ ...WIRE, series: null })
    expect(event.series).toBeNull()
  })

  test("all-day dates become local midnights, the end exclusive", () => {
    const event = parseEvent({
      ...WIRE,
      allDay: true,
      start: "2026-12-02",
      end: "2026-12-03",
    })
    expect(event.start).toEqual(new Date(2026, 11, 2))
    expect(event.end).toEqual(new Date(2026, 11, 4))
  })
})

describe("toEventInput", () => {
  test("carries the series rule, or null for a single event", () => {
    expect(toEventInput(parseEvent(WIRE)).recurrence).toEqual(RULE)
    expect(toEventInput(parseEvent({ ...WIRE, series: null })).recurrence).toBe(
      null
    )
  })

  test("an empty description is an empty string", () => {
    expect(toEventInput(parseEvent(WIRE)).description).toBe("")
  })
})

describe("serializeEventInput", () => {
  const input = toEventInput(parseEvent(WIRE))

  test("a timed rule sends the zone of the person", () => {
    const body = serializeEventInput(input)
    expect(body.recurrence).toEqual(RULE)
    expect(body.timeZone).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone)
    expect(body.start).toBe("2026-12-02T13:00:00.000Z")
  })

  test("no rule, no zone", () => {
    const body = serializeEventInput({ ...input, recurrence: null })
    expect(body.recurrence).toBeNull()
    expect(body.timeZone).toBeUndefined()
  })

  test("an all-day series sends no zone either", () => {
    const body = serializeEventInput({
      ...input,
      allDay: true,
      start: new Date(2026, 11, 2),
      end: new Date(2026, 11, 3),
    })
    expect(body.timeZone).toBeUndefined()
    expect(body.start).toBe("2026-12-02")
    expect(body.end).toBe("2026-12-02")
  })
})
