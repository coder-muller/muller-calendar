import { describe, expect, test } from "bun:test"

import { isValidEmail, maskEmail, normalizeEmails } from "./invitations"
import { resolveStatus } from "./public-invitation-routes"
import { isValidLogoUrl, validateSpaceFields } from "./space-input"

describe("normalizeEmails", () => {
  test("lowercases, trims and dedupes in first-seen order", () => {
    expect(
      normalizeEmails([" A@x.com", "b@x.com", "a@X.com", "", "  "])
    ).toEqual(["a@x.com", "b@x.com"])
  })

  test("keeps invalid addresses so they can be reported", () => {
    expect(normalizeEmails(["nope"])).toEqual(["nope"])
    expect(isValidEmail("nope")).toBe(false)
    expect(isValidEmail("a@b.co")).toBe(true)
  })
})

describe("maskEmail", () => {
  test("shows the first letter and the domain", () => {
    expect(maskEmail("guilherme@gmail.com")).toBe("g•••@gmail.com")
  })

  test("never throws on odd input", () => {
    expect(maskEmail("x")).toBe("•••")
    expect(maskEmail("@x.com")).toBe("•••")
  })
})

describe("resolveStatus", () => {
  const now = new Date("2026-12-02T12:00:00Z")

  test("pending until the expiry passes", () => {
    expect(
      resolveStatus("pending", new Date("2026-12-09T12:00:00Z"), now)
    ).toBe("pending")
    expect(
      resolveStatus("pending", new Date("2026-12-01T12:00:00Z"), now)
    ).toBe("expired")
  })

  test("finished statuses win over the date", () => {
    for (const status of ["accepted", "rejected", "canceled"] as const) {
      expect(resolveStatus(status, new Date("2020-01-01T00:00:00Z"), now)).toBe(
        status
      )
    }
  })
})

describe("space fields", () => {
  test("accepts only https logos", () => {
    expect(isValidLogoUrl("https://example.com/a.png")).toBe(true)
    expect(isValidLogoUrl("http://example.com/a.png")).toBe(false)
    expect(isValidLogoUrl("javascript:alert(1)")).toBe(false)
    expect(isValidLogoUrl("data:image/png;base64,AAAA")).toBe(false)
    expect(isValidLogoUrl(`https://e.com/${"a".repeat(3000)}`)).toBe(false)
  })

  test("checks only the fields that are present", () => {
    expect(() => validateSpaceFields(undefined)).not.toThrow()
    expect(() => validateSpaceFields({ logo: null })).not.toThrow()
    expect(() => validateSpaceFields({ name: "Casa" })).not.toThrow()
    expect(() => validateSpaceFields({ name: "   " })).toThrow()
    expect(() => validateSpaceFields({ name: "x".repeat(61) })).toThrow()
    expect(() => validateSpaceFields({ logo: "ftp://x" })).toThrow()
  })
})
