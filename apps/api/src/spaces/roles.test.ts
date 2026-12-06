import { describe, expect, test } from "bun:test"

import { roleSnapshot, type StoredRole } from "./roles"

const role: StoredRole = {
  id: "r1",
  key: "editor",
  label: "Editor",
  permissions: { event: ["update", "delete"], calendar: [] },
}

describe("roleSnapshot", () => {
  test("keeps what recreates the role, sorted", () => {
    expect(
      roleSnapshot(role, {
        restricted: true,
        levels: new Map([
          ["b", "read"],
          ["a", "edit"],
        ]),
      })
    ).toEqual({
      id: "r1",
      key: "editor",
      label: "Editor",
      permissions: { event: ["delete", "update"] },
      restricted: true,
      calendarAccess: { a: "edit", b: "read" },
    })
  })

  test("leaves out access of an unrestricted role", () => {
    const snapshot = roleSnapshot(role, {
      restricted: false,
      levels: new Map([["a", "edit"]]),
    })
    expect(snapshot).not.toHaveProperty("restricted")
    expect(snapshot).not.toHaveProperty("calendarAccess")
  })
})
