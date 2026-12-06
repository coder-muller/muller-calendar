import { describe, expect, test } from "bun:test"

import { mergeSnapshots, overridesSnapshot, type EventRow } from "./series-db"

const override = {
  id: "o1",
  organizationId: "org",
  calendarId: "cal",
  title: "Moved",
  description: null,
  allDay: false,
  links: [],
  startsAt: new Date("2026-01-02T10:00:00Z"),
  endsAt: new Date("2026-01-02T11:00:00Z"),
  createdBy: null,
  recurrence: null,
  timeZone: null,
  exdates: [],
  seriesId: "s1",
  originalStart: new Date("2026-01-02T09:00:00Z"),
} satisfies EventRow

describe("mergeSnapshots", () => {
  test("is null when nothing is kept", () => {
    expect(mergeSnapshots()).toBeNull()
    expect(mergeSnapshots(null, undefined, { before: null })).toBeNull()
  })

  test("joins the sides of every part", () => {
    expect(
      mergeSnapshots(
        { before: { a: 1 }, after: { a: 2 } },
        { before: { b: 1 } },
        { after: { c: 3 } }
      )
    ).toEqual({ before: { a: 1, b: 1 }, after: { a: 2, c: 3 } })
  })

  test("leaves a side without data as null", () => {
    expect(mergeSnapshots({ before: { a: 1 } })).toEqual({
      before: { a: 1 },
      after: null,
    })
  })
})

describe("overridesSnapshot", () => {
  test("is null without overrides", () => {
    expect(overridesSnapshot([])).toBeNull()
  })

  test("keeps each override compactly, ready to recreate", () => {
    expect(overridesSnapshot([override])).toEqual({
      before: {
        overrides: [
          {
            id: "o1",
            calendarId: "cal",
            title: "Moved",
            allDay: false,
            links: [],
            startsAt: "2026-01-02T10:00:00.000Z",
            endsAt: "2026-01-02T11:00:00.000Z",
            exdates: [],
            seriesId: "s1",
            originalStart: "2026-01-02T09:00:00.000Z",
          },
        ],
      },
    })
  })
})
