import fontkit from "@pdf-lib/fontkit"
import { describe, expect, test } from "bun:test"
import { PDFDocument } from "pdf-lib"

import { loadPdfFonts } from "./fonts"
import { TextKit } from "./pdf-text"

async function setup() {
  const bytes = await loadPdfFonts()
  const pdf = await PDFDocument.create()
  pdf.registerFontkit(fontkit)
  const font = await pdf.embedFont(bytes.regular, { subset: true })
  return { font, kit: new TextKit() }
}

describe("TextKit", () => {
  test("keeps Portuguese text and drops what the font cannot draw", async () => {
    const { font, kit } = await setup()
    expect(kit.clean("ção ãõ áéêíóôú àü – “a” … ·", font)).toBe(
      "ção ãõ áéêíóôú àü – “a” … ·"
    )
    expect(kit.clean("🎂 Aniversário 中文 Ω", font)).toBe(" Aniversário  ")
    expect(kit.clean("a\u0000b\u0007c\u001Fd", font)).toBe("abcd")
    expect(kit.clean("é", font)).toBe("é")
    expect(kit.clean("a\tb\r\nc", font)).toBe("a b\nc")
  })

  test("every wrapped line fits the width, even for unbreakable words", async () => {
    const { font, kit } = await setup()
    for (const text of [
      "x".repeat(5000),
      `https://example.com/${"a".repeat(2048)}`,
      "ab ".repeat(300),
    ]) {
      const lines = kit.wrap(font, 9, text, 200)
      expect(lines.length).toBeGreaterThan(1)
      for (const line of lines)
        expect(kit.width(font, 9, line)).toBeLessThanOrEqual(200)
      expect(lines.join("").replaceAll(" ", "")).toBe(text.replaceAll(" ", ""))
    }
  })

  test("a column narrower than a character still terminates", async () => {
    const { font, kit } = await setup()
    expect(kit.wrap(font, 9, "WWWW", 1)).toEqual(["W", "W", "W", "W"])
  })

  test("paragraph breaks survive, once, never at the ends", async () => {
    const { font, kit } = await setup()
    expect(kit.wrap(font, 9, "\n\na\n\n\n\nb\n\n", 200)).toEqual(["a", "", "b"])
  })

  test("fit and clamp end in an ellipsis within the width", async () => {
    const { font, kit } = await setup()
    const fitted = kit.fit(font, 9, "palavra ".repeat(50), 100)
    expect(fitted.endsWith("…")).toBe(true)
    expect(kit.width(font, 9, fitted)).toBeLessThanOrEqual(100)
    const lines = kit.clamp(font, 9, ["um", "dois", "três", "quatro"], 2, 100)
    expect(lines).toEqual(["um", "dois…"])
  })
})
