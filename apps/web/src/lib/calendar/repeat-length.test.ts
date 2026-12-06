import { describe, expect, test } from "bun:test"

import type { RecurrenceRule } from "api/calendar-recurrence"

import { outlastsItsRepeat } from "./repeat-length"

const HOUR = 3_600_000
const daily: RecurrenceRule = {
  freq: "daily",
  interval: 1,
  ends: { kind: "never" },
}

function span(hours: number, recurrence: RecurrenceRule | null = daily) {
  const start = new Date("2026-03-02T09:00:00Z")
  return {
    start,
    end: new Date(start.getTime() + hours * HOUR),
    allDay: false,
    recurrence,
  }
}

describe("outlastsItsRepeat", () => {
  test("a new event is checked", () => {
    expect(outlastsItsRepeat(span(24), null)).toBe(false)
    expect(outlastsItsRepeat(span(25), null)).toBe(true)
    expect(outlastsItsRepeat(span(100, null), null)).toBe(false)
  })

  test("a legacy series stays editable while rule and length are unchanged", () => {
    const legacy = span(72)
    expect(outlastsItsRepeat(span(72), legacy)).toBe(false)
    expect(outlastsItsRepeat(span(73), legacy)).toBe(true)
    expect(outlastsItsRepeat(span(72, { ...daily, interval: 2 }), legacy)).toBe(
      true
    )
  })

  test("adding a rule to a single event is checked", () => {
    expect(outlastsItsRepeat(span(72), span(72, null))).toBe(true)
  })
})
