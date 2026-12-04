import { describe, expect, test } from "bun:test"

import {
  diffEvent,
  filterForViewer,
  mergeChanges,
  withinBurst,
  type ActivityDetails,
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
      {
        field: "recurrence",
        from: null,
        to: weekly,
        fromAnchor: "2026-03-02T12:00:00.000Z",
        toAnchor: "2026-03-02T12:00:00.000Z",
      },
    ])
    // All-day sides are anchored by their day, like event starts on the wire.
    expect(
      diffEvent(base, {
        ...base,
        allDay: true,
        startsAt: new Date("2026-03-05T00:00:00Z"),
        recurrence: weekly,
      })
    ).toContainEqual(
      expect.objectContaining({
        field: "recurrence",
        fromAnchor: "2026-03-02T12:00:00.000Z",
        toAnchor: "2026-03-05",
      })
    )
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

const recurrence = (
  from: RecurrenceRule | null,
  to: RecurrenceRule | null,
  fromAnchor: string,
  toAnchor: string
): StoredChange => ({ field: "recurrence", from, to, fromAnchor, toAnchor })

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
        [{ ...recurrence(null, weekly, "a", "b") }],
        [{ ...recurrence(weekly, null, "b", "c") }]
      )
    ).toEqual([])
  })

  test("recurrence keeps the earliest from-anchor and newest to-anchor", () => {
    const monthly: RecurrenceRule = { ...weekly, freq: "monthly" }
    expect(
      mergeChanges(
        [recurrence(null, weekly, "a", "b")],
        [recurrence(weekly, monthly, "b", "c")]
      )
    ).toEqual([recurrence(null, monthly, "a", "c")])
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

const entry = (
  id: string,
  action: string,
  calendars?: { from: string; to: string }
) => ({
  id,
  action,
  details: {
    calendars,
    changes: [title("Psiquiatra", "Reunião")],
  } satisfies ActivityDetails,
})
describe("filterForViewer", () => {
  const visible = new Set(["shared"])

  test("created always stays", () => {
    const created = entry("1", "created", { from: "private", to: "private" })
    expect(filterForViewer([created], visible)).toEqual([created])
  })

  test("entries in hidden calendars are dropped", () => {
    const hidden = entry("1", "updated", { from: "private", to: "private" })
    const movedAway = entry("2", "updated", { from: "shared", to: "private" })
    expect(filterForViewer([hidden, movedAway], visible)).toEqual([])
  })

  test("entries in visible calendars stay whole", () => {
    const shown = entry("1", "updated", { from: "shared", to: "shared" })
    expect(filterForViewer([shown], visible)).toEqual([shown])
  })

  test("a move out of a hidden calendar keeps only the move", () => {
    const [moved] = filterForViewer(
      [entry("1", "updated", { from: "private", to: "shared" })],
      visible
    )
    expect(moved?.details.changes).toEqual([
      { field: "calendar", from: "private", to: "shared" },
    ])
  })

  test("entries without calendars count as visible", () => {
    const old = entry("1", "updated")
    expect(filterForViewer([old], visible)).toEqual([old])
  })
})

describe("withinBurst", () => {
  const start = new Date("2026-03-02T12:00:00Z")
  test("counts from the start of the burst", () => {
    expect(withinBurst(start, new Date("2026-03-02T12:05:00Z"))).toBe(true)
    expect(withinBurst(start, new Date("2026-03-02T12:05:01Z"))).toBe(false)
  })
})
