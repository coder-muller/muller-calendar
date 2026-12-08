import { describe, expect, test } from "bun:test"

import { canBeTemplateCalendar } from "./templates-shared"

describe("canBeTemplateCalendar", () => {
  test("rejects a private calendar, which would leak to the whole space", () => {
    expect(canBeTemplateCalendar({ visibility: "private", kind: "standard" })).toBe(
      false
    )
  })

  test("rejects the holidays calendar, which stores no events", () => {
    expect(canBeTemplateCalendar({ visibility: "space", kind: "holidays" })).toBe(
      false
    )
  })

  test("accepts a shared regular calendar", () => {
    expect(canBeTemplateCalendar({ visibility: "space", kind: "standard" })).toBe(
      true
    )
  })
})
