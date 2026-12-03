import { describe, expect, test } from "bun:test"

import {
  hasOwnerRole,
  mergePermissions,
  parseStoredPermissions,
  resolvePermissions,
  roleParts,
  sanitizePermissions,
} from "./permissions"
import { ALL_PERMISSIONS } from "./shared"

describe("roles", () => {
  test("splits comma-separated roles", () => {
    expect(roleParts("admin, member,")).toEqual(["admin", "member"])
    expect(roleParts("")).toEqual([])
  })

  test("detects the owner among several roles", () => {
    expect(hasOwnerRole("owner")).toBe(true)
    expect(hasOwnerRole("member,owner")).toBe(true)
    expect(hasOwnerRole("not-owner-x")).toBe(false)
  })
})

describe("sanitizePermissions", () => {
  test("drops unknown resources and actions", () => {
    expect(
      sanitizePermissions({
        member: ["update", "explode"],
        bogus: ["read"],
        invitation: "create",
      })
    ).toEqual({ member: ["update"] })
  })

  test("returns nothing for non-objects", () => {
    expect(sanitizePermissions(null)).toEqual({})
    expect(sanitizePermissions("x")).toEqual({})
  })

  test("drops the retired organization:delete from old stored roles", () => {
    expect(
      parseStoredPermissions(
        '{"organization":["update","delete"],"ac":["read"]}'
      )
    ).toEqual({ organization: ["update"], ac: ["read"] })
    expect(sanitizePermissions({ organization: ["delete"] })).toEqual({})
  })

  test("orders actions as the catalog does", () => {
    expect(sanitizePermissions({ ac: ["delete", "create"] })).toEqual({
      ac: ["create", "delete"],
    })
  })
})

describe("stored permissions", () => {
  test("parses the JSON column and survives garbage", () => {
    expect(parseStoredPermissions('{"member":["delete"]}')).toEqual({
      member: ["delete"],
    })
    expect(parseStoredPermissions("not json")).toEqual({})
    expect(parseStoredPermissions(null)).toEqual({})
  })

  test("merges the union of several roles", () => {
    expect(
      mergePermissions([{ member: ["update"] }, { member: ["delete"] }, {}])
    ).toEqual({ member: ["update", "delete"] })
  })
})

describe("resolvePermissions", () => {
  const stored = new Map([["admin", { member: ["update" as const] }]])

  test("the owner gets everything without reading roles", () => {
    expect(resolvePermissions("owner", new Map())).toEqual(ALL_PERMISSIONS)
  })

  test("other roles resolve through the stored ones", () => {
    expect(resolvePermissions("admin", stored)).toEqual({ member: ["update"] })
  })

  test("a role that no longer exists grants nothing", () => {
    expect(resolvePermissions("deleted-abc123", stored)).toEqual({})
  })
})
