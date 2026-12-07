import { describe, expect, test } from "bun:test"

import {
  ALL_PERMISSIONS,
  canGrant,
  ACCESS_PRESETS,
  diffPermissions,
  permissionEntries,
  presetOf,
  sanitizePermissions,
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

describe("the catalog", () => {
  test("holds no roles resource and deleting a space is not in it", () => {
    expect(Object.keys(statement)).not.toContain("ac")
    expect(Object.keys(statement.organization)).toHaveLength(1)
    expect(statement.organization).not.toContain("delete")
    expect(
      PERMISSION_CATALOG.flatMap((entry) =>
        entry.actions.map((action) => `${entry.resource}:${action.action}`)
      )
    ).not.toContain("organization:delete")
  })

  test("member.update reads as changing members' access", () => {
    const action = PERMISSION_CATALOG.find(
      (entry) => entry.resource === "member"
    )?.actions.find((item) => item.action === "update")
    expect(action?.label).toBe("Alterar o acesso de membros")
    expect(action?.description).toBe(
      "Mudar o que outras pessoas podem fazer no espaço."
    )
  })

  test("no copy talks about roles", () => {
    const copy = PERMISSION_CATALOG.flatMap((entry) => [
      entry.label,
      ...entry.actions.flatMap((action) => [action.label, action.description]),
    ]).join(" ")
    expect(copy.toLowerCase()).not.toContain("cargo")
  })
})

describe("sanitizePermissions", () => {
  test("drops unknown resources and actions, keeps catalog order", () => {
    expect(
      sanitizePermissions({
        audit: ["read"],
        member: ["update", "explode"],
        ac: ["create"],
        nothing: ["x"],
      })
    ).toEqual({ member: ["update"], audit: ["read"] })
    expect(
      Object.keys(sanitizePermissions({ audit: ["read"], member: ["delete"] }))
    ).toEqual(["member", "audit"])
  })

  test("reads anything that is not an object as empty", () => {
    expect(sanitizePermissions(null)).toEqual({})
    expect(sanitizePermissions("x")).toEqual({})
    expect(sanitizePermissions({ member: "update" })).toEqual({})
  })
})

describe("permissionEntries and diffPermissions", () => {
  test("list resource.action entries in catalog order", () => {
    expect(
      permissionEntries({ audit: ["read"], member: ["update", "delete"] })
    ).toEqual(["member.update", "member.delete", "audit.read"])
  })

  test("report what was added and removed", () => {
    expect(
      diffPermissions(
        { member: ["update"], audit: ["read"] },
        { member: ["update", "delete"], event: ["update"] }
      )
    ).toEqual({
      added: ["member.delete", "event.update"],
      removed: ["audit.read"],
    })
    expect(diffPermissions({}, {})).toEqual({ added: [], removed: [] })
  })
})

describe("presets", () => {
  test("basic is nothing on every calendar; full is everything on every calendar", () => {
    expect(ACCESS_PRESETS.basic).toEqual({
      permissions: {},
      calendarAccess: { restricted: false, levels: {} },
    })
    expect(ACCESS_PRESETS.full.permissions).toEqual(ALL_PERMISSIONS)
    expect(ACCESS_PRESETS.full.calendarAccess.restricted).toBe(false)
  })

  test("presetOf recognises each preset by content", () => {
    expect(presetOf(ACCESS_PRESETS.basic)).toBe("basic")
    expect(presetOf(ACCESS_PRESETS.full)).toBe("full")
    expect(
      presetOf({
        permissions: { audit: ["read"] },
        calendarAccess: { restricted: false, levels: {} },
      })
    ).toBe("custom")
  })

  test("a restricted member is custom, even with nothing or everything", () => {
    const restricted = { restricted: true, levels: { a: "read" as const } }
    expect(presetOf({ permissions: {}, calendarAccess: restricted })).toBe(
      "custom"
    )
    expect(
      presetOf({ permissions: ALL_PERMISSIONS, calendarAccess: restricted })
    ).toBe("custom")
  })

  test("action order and unknown keys do not matter", () => {
    expect(
      presetOf({
        permissions: {
          audit: ["read"],
          event: ["delete", "update"],
          calendar: ["delete", "create", "update"],
          invitation: ["cancel", "create"],
          member: ["delete", "update"],
          organization: ["update"],
          // @ts-expect-error -- an unknown resource from an old client
          ac: ["read"],
        },
        calendarAccess: { restricted: false, levels: {} },
      })
    ).toBe("full")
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
