import { describe, expect, test } from "bun:test"

import {
  ALL_PERMISSIONS,
  canGrant,
  DEFAULT_ROLES,
  PERMISSION_CATALOG,
  PERMISSION_RESOURCES,
  randomLogoSeed,
  spaceLogoUrl,
  statement,
} from "./shared"

describe("space logos", () => {
  test("keep the style and vary only the seed", () => {
    const url = new URL(spaceLogoUrl("fulvs24d"))
    expect(url.pathname).toBe("/11.x/slice/svg")
    expect(url.searchParams.get("backgroundColor")).toBe("0f0f12")
    expect(url.searchParams.get("bodyColor")).toBe(
      "ff2e88,00e5ff,7cff00,ffe600,ff6a00,b400ff"
    )
    expect(url.searchParams.get("seed")).toBe("fulvs24d")
  })

  test("random seeds are short and differ", () => {
    const seed = randomLogoSeed()
    expect(seed).toMatch(/^[a-z0-9]{8}$/)
    expect(randomLogoSeed()).not.toBe(seed)
  })
})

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
  test("admin holds the whole catalog; deleting a space is not in it", () => {
    const admin = DEFAULT_ROLES.find((role) => role.key === "admin")
    expect(admin?.permissions.organization).toEqual(["update"])
    expect(admin?.permissions).toEqual(ALL_PERMISSIONS)
    expect(Object.keys(statement.organization)).toHaveLength(1)
    expect(statement.organization).not.toContain("delete")
    expect(
      PERMISSION_CATALOG.flatMap((entry) =>
        entry.actions.map((action) => `${entry.resource}:${action.action}`)
      )
    ).not.toContain("organization:delete")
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
