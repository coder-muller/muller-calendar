import { describe, expect, test } from "bun:test"

import {
  ALL_PERMISSIONS,
  canGrant,
  DEFAULT_ROLES,
  PERMISSION_CATALOG,
  PERMISSION_RESOURCES,
  statement,
} from "./shared"

describe("canGrant", () => {
  test("allows a subset of what the actor holds", () => {
    expect(
      canGrant(
        { member: ["update", "delete"], invitation: ["create"] },
        { member: ["update"] }
      )
    ).toBe(true)
  })

  test("allows an empty target, even for an actor with nothing", () => {
    expect(canGrant({}, {})).toBe(true)
    expect(canGrant({}, { member: [] })).toBe(true)
  })

  test("rejects an action the actor lacks", () => {
    expect(
      canGrant({ member: ["update"] }, { member: ["update", "delete"] })
    ).toBe(false)
  })

  test("rejects a resource the actor lacks", () => {
    expect(canGrant({ member: ["update"] }, { organization: ["update"] })).toBe(
      false
    )
  })

  test("the owner's full set can grant anything", () => {
    expect(canGrant(ALL_PERMISSIONS, ALL_PERMISSIONS)).toBe(true)
  })
})

describe("default roles", () => {
  test("admin holds everything except deleting the space", () => {
    const admin = DEFAULT_ROLES.find((role) => role.key === "admin")
    expect(admin?.permissions.organization).toEqual(["update"])
    expect(canGrant(ALL_PERMISSIONS, admin?.permissions ?? {})).toBe(true)
    expect(canGrant(admin?.permissions ?? {}, ALL_PERMISSIONS)).toBe(false)
  })

  test("member holds nothing", () => {
    const member = DEFAULT_ROLES.find((role) => role.key === "member")
    expect(member?.permissions).toEqual({})
  })
})

describe("permission resources", () => {
  test("list every resource of the statement", () => {
    const listed: string[] = [...PERMISSION_RESOURCES]
    expect(listed).toEqual(Object.keys(statement))
  })
})

describe("permission catalog", () => {
  test("describes exactly the statement, action by action", () => {
    type Shape = { resource: string; actions: string[] }
    const described: Shape[] = PERMISSION_CATALOG.map((entry) => ({
      resource: entry.resource,
      actions: entry.actions.map((action) => action.action),
    }))
    const declared: Shape[] = Object.entries(statement).map(
      ([resource, actions]) => ({ resource, actions: [...actions] })
    )
    expect(described).toEqual(declared)
  })
})
