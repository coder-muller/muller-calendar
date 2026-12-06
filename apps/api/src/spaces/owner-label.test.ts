import { describe, expect, test } from "bun:test"

import { displayRoleLabel } from "./db"
import { roleLabelFor } from "./queries"
import type { StoredRole } from "./roles"

function roles(ownerLabel?: string) {
  const member: StoredRole = {
    id: "r1",
    key: "member",
    label: "Membro",
    permissions: {},
  }
  return Object.assign(new Map([["member", member]]), { ownerLabel })
}

describe("displayRoleLabel", () => {
  test("the owner reads as Dono until the space renames it", () => {
    expect(displayRoleLabel("owner", null)).toBe("Dono")
    expect(displayRoleLabel("owner", null, null)).toBe("Dono")
    expect(displayRoleLabel("owner", null, "Sócio")).toBe("Sócio")
  })

  test("other roles ignore the owner label", () => {
    expect(displayRoleLabel("member", "Membro", "Sócio")).toBe("Membro")
  })
})

describe("roleLabelFor", () => {
  test("uses the space's owner label", () => {
    expect(roleLabelFor("owner", roles("Sócio"))).toBe("Sócio")
    expect(roleLabelFor("owner,member", roles("Sócio"))).toBe("Sócio, Membro")
    expect(roleLabelFor("owner", roles())).toBe("Dono")
  })
})
