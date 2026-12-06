import { describe, expect, test } from "bun:test"

import type { StoredChange } from "../calendar/activity"
import {
  auditEventChanges,
  snapshotDelta,
  snapshotOf,
  spaceUpdateChanges,
} from "./record"

const blue = { id: "c1", name: "Geral", color: "blue" }

describe("auditEventChanges", () => {
  test("keeps titles and drops description text", () => {
    const changes: StoredChange[] = [
      { field: "title", from: "A", to: "B" },
      { field: "description", from: "secret", to: "other" },
    ]
    const result = auditEventChanges(changes, new Map())
    expect(result).toEqual([
      { field: "title", from: "A", to: "B" },
      { field: "description" },
    ])
    expect(JSON.stringify(result)).not.toContain("secret")
  })

  test("resolves calendars, falling back to the bare id", () => {
    const result = auditEventChanges(
      [{ field: "calendar", from: "c1", to: "gone" }],
      new Map([["c1", blue]])
    )
    expect(result).toEqual([
      {
        field: "calendar",
        from: blue,
        to: { id: "gone", name: "" },
      },
    ])
  })

  test("serializes times like the activity history", () => {
    const result = auditEventChanges(
      [
        {
          field: "time",
          from: {
            allDay: false,
            startsAt: "2026-03-04T10:00:00.000Z",
            endsAt: "2026-03-04T11:00:00.000Z",
          },
          to: {
            allDay: true,
            startsAt: "2026-03-04T00:00:00.000Z",
            endsAt: "2026-03-05T00:00:00.000Z",
          },
        },
      ],
      new Map()
    )
    expect(result).toEqual([
      {
        field: "time",
        from: {
          allDay: false,
          start: "2026-03-04T10:00:00.000Z",
          end: "2026-03-04T11:00:00.000Z",
        },
        to: { allDay: true, start: "2026-03-04", end: "2026-03-04" },
      },
    ])
  })

  test("turns links into added and removed", () => {
    const result = auditEventChanges(
      [{ field: "links", from: ["a", "b"], to: ["b", "c"] }],
      new Map()
    )
    expect(result).toEqual([{ field: "links", added: ["c"], removed: ["a"] }])
  })
})

describe("spaceUpdateChanges", () => {
  const current = { name: "Casa", logo: "a.png" }

  test("diffs only the fields that were sent and changed", () => {
    expect(spaceUpdateChanges(current, { name: "Lar" })).toEqual([
      { field: "name", from: "Casa", to: "Lar" },
    ])
    expect(
      spaceUpdateChanges(current, { name: "Casa", logo: "a.png" })
    ).toEqual([])
    expect(spaceUpdateChanges(current, {})).toEqual([])
  })

  test("treats an empty logo as removed", () => {
    expect(spaceUpdateChanges(current, { logo: "" })).toEqual([
      { field: "logo", from: "a.png", to: null },
    ])
    expect(
      spaceUpdateChanges({ name: "Casa", logo: null }, { logo: "" })
    ).toEqual([])
  })
})

describe("snapshotOf", () => {
  test("drops nulls, undefined and organizationId, and serializes dates", () => {
    const at = new Date("2026-01-02T03:04:05.000Z")
    expect(
      snapshotOf({
        id: "e1",
        organizationId: "o1",
        title: "A",
        description: null,
        extra: undefined,
        startsAt: at,
        nested: { at, list: [at, 1] },
      })
    ).toEqual({
      id: "e1",
      title: "A",
      startsAt: "2026-01-02T03:04:05.000Z",
      nested: {
        at: "2026-01-02T03:04:05.000Z",
        list: ["2026-01-02T03:04:05.000Z", 1],
      },
    })
  })

  test("omits the given keys", () => {
    expect(snapshotOf({ id: "e1", secret: "x" }, ["secret"])).toEqual({
      id: "e1",
    })
  })
})

describe("snapshotDelta", () => {
  test("keeps only changed fields on both sides, nulls included", () => {
    const at = new Date("2026-01-02T00:00:00.000Z")
    expect(
      snapshotDelta(
        { title: "A", note: "n", startsAt: at, updatedAt: 1 },
        { title: "B", note: null, startsAt: new Date(at), updatedAt: 2 }
      )
    ).toEqual({
      before: { title: "A", note: "n" },
      after: { title: "B", note: null },
    })
  })

  test("ignores bookkeeping and given fields, and is null when unchanged", () => {
    expect(
      snapshotDelta(
        { a: 1, updatedAt: 1, createdAt: 1, organizationId: "o1", skip: 1 },
        { a: 1, updatedAt: 2, createdAt: 2, organizationId: "o2", skip: 2 },
        ["skip"]
      )
    ).toBeNull()
  })

  test("compares nested values by content", () => {
    expect(snapshotDelta({ r: { a: [1] } }, { r: { a: [1] } })).toBeNull()
    expect(snapshotDelta({ r: { a: [1] } }, { r: { a: [2] } })).not.toBeNull()
  })
})
