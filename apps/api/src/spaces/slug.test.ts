import { describe, expect, test } from "bun:test"

import { pickSlug, slugCandidates, slugify } from "./slug"

describe("slugify", () => {
  test("folds accents and joins words with dashes", () => {
    expect(slugify("Espaço da Gestão")).toBe("espaco-da-gestao")
  })

  test("drops symbols and trims dashes", () => {
    expect(slugify("  --Meu_Espaço!!  ")).toBe("meu-espaco")
  })

  test("is empty when nothing usable remains", () => {
    expect(slugify("🙂🙂")).toBe("")
  })

  test("is capped without leaving a trailing dash", () => {
    const slug = slugify(`${"a".repeat(47)} b`)
    expect(slug.length).toBeLessThanOrEqual(48)
    expect(slug.endsWith("-")).toBe(false)
  })
})

describe("pickSlug", () => {
  test("uses the plain slug when free", () => {
    expect(pickSlug("Minha Casa", new Set())).toBe("minha-casa")
  })

  test("walks the readable suffixes, then numbers", () => {
    expect(pickSlug("Casa", new Set(["casa"]))).toBe("casa-hq")
    expect(pickSlug("Casa", new Set(["casa", "casa-hq"]))).toBe("casa-app")
    expect(
      pickSlug(
        "Casa",
        new Set(["casa", "casa-hq", "casa-app", "casa-team", "casa-cloud"])
      )
    ).toBe("casa-2")
  })

  test("falls back to a generic base for unusable names", () => {
    expect(pickSlug("🙂", new Set())).toBe("space")
  })

  test("falls back to a time-based slug when every candidate is taken", () => {
    const taken = new Set(slugCandidates("Casa"))
    const slug = pickSlug("Casa", taken)
    expect(taken.has(slug)).toBe(false)
    expect(slug.startsWith("casa-")).toBe(true)
  })
})
