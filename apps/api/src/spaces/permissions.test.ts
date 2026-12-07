import { describe, expect, test } from "bun:test"

import { hasOwnerRole, roleParts } from "./permissions"

describe("roles", () => {
  test("splits comma-separated roles", () => {
    expect(roleParts("owner, member,")).toEqual(["owner", "member"])
    expect(roleParts("")).toEqual([])
  })

  test("detects the owner among several roles", () => {
    expect(hasOwnerRole("owner")).toBe(true)
    expect(hasOwnerRole("member,owner")).toBe(true)
    expect(hasOwnerRole("member")).toBe(false)
    expect(hasOwnerRole("not-owner-x")).toBe(false)
  })
})
