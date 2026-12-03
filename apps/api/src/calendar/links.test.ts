import { describe, expect, test } from "bun:test"

import { normalizeLink, sanitizeLinks } from "./links"

describe("normalizeLink", () => {
  test("accepts http and https, trimmed", () => {
    expect(normalizeLink("  https://meet.google.com/abc-defg-hij ")).toBe(
      "https://meet.google.com/abc-defg-hij"
    )
    expect(normalizeLink("http://example.com")).toBe("http://example.com")
  })

  test("rejects dangerous and non-http schemes", () => {
    expect(normalizeLink("javascript:alert(1)")).toBeNull()
    expect(normalizeLink("data:text/html,<script>1</script>")).toBeNull()
    expect(normalizeLink("ftp://example.com")).toBeNull()
    expect(normalizeLink("file:///etc/passwd")).toBeNull()
    expect(normalizeLink("JaVaScRiPt:alert(1)")).toBeNull()
  })

  test("rejects empty, relative and oversized values", () => {
    expect(normalizeLink("   ")).toBeNull()
    expect(normalizeLink("example.com")).toBeNull()
    expect(normalizeLink("/relative")).toBeNull()
    expect(normalizeLink(`https://a.com/${"x".repeat(2048)}`)).toBeNull()
  })
})

describe("sanitizeLinks", () => {
  test("removes duplicates keeping order", () => {
    expect(
      sanitizeLinks(["https://a.com", "https://b.com", " https://a.com "])
    ).toEqual({ ok: true, links: ["https://a.com", "https://b.com"] })
  })

  test("an empty list is fine", () => {
    expect(sanitizeLinks([])).toEqual({ ok: true, links: [] })
  })

  test("one bad link rejects the list", () => {
    expect(sanitizeLinks(["https://a.com", "javascript:alert(1)"])).toEqual({
      ok: false,
      reason: "INVALID_LINK",
    })
  })

  test("caps the count", () => {
    const many = Array.from({ length: 6 }, (_, i) => `https://a.com/${i}`)
    expect(sanitizeLinks(many)).toEqual({ ok: false, reason: "TOO_MANY_LINKS" })
    expect(sanitizeLinks(many.slice(0, 5)).ok).toBe(true)
  })
})
