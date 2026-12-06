import { describe, expect, test } from "bun:test"

import type { RoleCalendarData } from "../calendar/role-access"
import { snapshotCalendars } from "./role-audit"

const data = (
  restricted: string[],
  grants: Record<string, string[]>
): RoleCalendarData => ({
  restrictedRoleIds: new Set(restricted),
  grants: new Map(
    Object.entries(grants).map(([role, ids]) => [
      role,
      new Map(ids.map((id) => [id, "read" as const])),
    ])
  ),
})

describe("snapshotCalendars", () => {
  test("names every granted calendar of a restricted role, before and after", () => {
    const before = data(["r1"], { r1: ["a", "b"], r2: ["z"] })
    const after = data(["r1"], { r1: ["b", "c"] })
    expect(snapshotCalendars("r1", before, after)).toEqual([
      { id: "a", visibility: "space", ownerId: null },
      { id: "b", visibility: "space", ownerId: null },
      { id: "c", visibility: "space", ownerId: null },
    ])
  })

  test("names nothing for an unrestricted role", () => {
    expect(snapshotCalendars("r1", data([], { r1: ["a"] }))).toEqual([])
  })

  test("counts a restriction that was lifted by the change", () => {
    const before = data(["r1"], { r1: ["a"] })
    const after = data([], {})
    expect(snapshotCalendars("r1", before, after).map((c) => c.id)).toEqual([
      "a",
    ])
  })
})
