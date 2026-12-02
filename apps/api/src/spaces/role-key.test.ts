import { describe, expect, test } from "bun:test"

import {
  generateRoleKey,
  normalizeRoleLabel,
  slugifyRoleLabel,
} from "./role-key"

describe("role keys", () => {
  test("slugifies a label", () => {
    expect(slugifyRoleLabel("Gestão de Equipe")).toBe("gestao-de-equipe")
  })

  test("keys end in a random suffix, so they never collide with fixed roles", () => {
    const keys = new Set(
      Array.from({ length: 50 }, () => generateRoleKey("Admin"))
    )
    expect(keys.size).toBe(50)
    for (const key of keys) {
      expect(key).toMatch(/^admin-[a-z0-9]{6}$/)
      expect(["owner", "admin", "member"]).not.toContain(key)
    }
  })

  test("labels with no usable letters still get a key", () => {
    expect(generateRoleKey("🙂🙂")).toMatch(/^role-[a-z0-9]{6}$/)
  })

  test("labels compare without case or accents", () => {
    expect(normalizeRoleLabel("  Gestão ")).toBe(normalizeRoleLabel("gestao"))
  })
})
