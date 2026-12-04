import { describe, expect, test } from "bun:test"

import {
  diffEvent,
  mergeChanges,
  rowOfSnapshot,
  snapshotOf,
  type Diffable,
  type StoredChange,
} from "./activity"
import type { RecurrenceRule } from "./recurrence"

const weekly: RecurrenceRule = {
  freq: "weekly",
  interval: 1,
  ends: { kind: "never" },
}

const base: Diffable = {
  calendarId: "c1",
  title: "Standup",
  description: null,
  allDay: false,
  links: ["https://a.test", "https://b.test"],
  startsAt: new Date("2026-03-02T12:00:00Z"),
  endsAt: new Date("2026-03-02T13:00:00Z"),
  recurrence: null,
}

describe("diffEvent", () => {
  test("nothing changed", () => {
    expect(diffEvent(base, { ...base })).toEqual([])
  })

  test("reports only the fields that changed", () => {
    const changes = diffEvent(base, {
      ...base,
      title: "Sync",
      calendarId: "c2",
    })
    expect(changes).toEqual([
      { field: "title", from: "Standup", to: "Sync" },
      { field: "calendar", from: "c1", to: "c2" },
    ])
  })

  test("an empty description is the same as none", () => {
    expect(diffEvent(base, { ...base, description: "" })).toEqual([])
    expect(diffEvent(base, { ...base, description: "Notes" })).toEqual([
      { field: "description", from: null, to: "Notes" },
    ])
  })

  test("links compare as sets", () => {
    expect(
      diffEvent(base, { ...base, links: ["https://b.test", "https://a.test"] })
    ).toEqual([])
    expect(diffEvent(base, { ...base, links: ["https://a.test"] })).toEqual([
      {
        field: "links",
        from: base.links,
        to: ["https://a.test"],
      },
    ])
  })

  test("time compares the all-day flag and both instants", () => {
    const moved = { ...base, endsAt: new Date("2026-03-02T14:00:00Z") }
    expect(diffEvent(base, moved)).toEqual([
      {
        field: "time",
        from: {
          allDay: false,
          startsAt: "2026-03-02T12:00:00.000Z",
          endsAt: "2026-03-02T13:00:00.000Z",
        },
        to: {
          allDay: false,
          startsAt: "2026-03-02T12:00:00.000Z",
          endsAt: "2026-03-02T14:00:00.000Z",
        },
      },
    ])
    expect(diffEvent(base, { ...base, allDay: true })).toHaveLength(1)
  })

  test("recurrence compares by what affects occurrences", () => {
    expect(diffEvent(base, { ...base, recurrence: weekly })).toEqual([
      { field: "recurrence", from: null, to: weekly },
    ])
    expect(
      diffEvent(
        { ...base, recurrence: weekly },
        { ...base, recurrence: { ...weekly } }
      )
    ).toEqual([])
  })
})

const title = (from: string, to: string): StoredChange => ({
  field: "title",
  from,
  to,
})

describe("mergeChanges", () => {
  test("keeps the earliest from and the newest to", () => {
    expect(mergeChanges([title("A", "B")], [title("B", "C")])).toEqual([
      title("A", "C"),
    ])
  })

  test("drops a field that ended where it began", () => {
    expect(mergeChanges([title("A", "B")], [title("B", "A")])).toEqual([])
  })

  test("keeps fields only one side touched", () => {
    const merged = mergeChanges(
      [title("A", "B")],
      [{ field: "calendar", from: "c1", to: "c2" }]
    )
    expect(merged).toEqual([
      title("A", "B"),
      { field: "calendar", from: "c1", to: "c2" },
    ])
  })

  test("links net out as sets", () => {
    const merged = mergeChanges(
      [{ field: "links", from: ["a"], to: ["a", "b"] }],
      [{ field: "links", from: ["a", "b"], to: ["a"] }]
    )
    expect(merged).toEqual([])
  })

  test("a description that returns to its text is a no-op", () => {
    expect(
      mergeChanges(
        [{ field: "description", from: null, to: "x" }],
        [{ field: "description", from: "x", to: "" }]
      )
    ).toEqual([])
  })

  test("recurrence nets out through sameRule", () => {
    expect(
      mergeChanges(
        [{ field: "recurrence", from: null, to: weekly }],
        [{ field: "recurrence", from: weekly, to: null }]
      )
    ).toEqual([])
  })
})

describe("snapshots", () => {
  test("round trip through JSON", () => {
    const row = {
      id: "e1",
      organizationId: "o1",
      calendarId: "c1",
      title: "Standup",
      description: null,
      allDay: false,
      links: [],
      startsAt: new Date("2026-03-02T12:00:00Z"),
      endsAt: new Date("2026-03-02T13:00:00Z"),
      createdBy: "u1",
      recurrence: null,
      timeZone: null,
      exdates: [new Date("2026-03-09T12:00:00Z")],
      seriesId: null,
      originalStart: null,
      createdAt: new Date("2026-03-01T08:00:00Z"),
    }
    const restored = rowOfSnapshot(JSON.parse(JSON.stringify(snapshotOf(row))))
    expect(restored).toEqual(row)
  })
})
