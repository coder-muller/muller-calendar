import { describe, expect, test } from "bun:test"

import { exportFileName } from "./file-name"
import type { ExportPeriod } from "./options"

const month: ExportPeriod = {
  preset: "this-month",
  from: "2026-12-01",
  to: "2026-12-31",
}
const day: ExportPeriod = {
  preset: "today",
  from: "2026-12-05",
  to: "2026-12-05",
}

const nameAs = (format: "pdf" | "xlsx" | "docx") =>
  exportFileName({ spaceName: "Muller", period: day, format })
const nameOf = (spaceName: string) =>
  exportFileName({ spaceName, period: day, format: "pdf" })

describe("exportFileName", () => {
  test("a range", () => {
    expect(
      exportFileName({ spaceName: "Muller", period: month, format: "pdf" })
    ).toBe("agenda-muller-2026-12-01-a-2026-12-31.pdf")
  })

  test("a single day", () => {
    expect(
      exportFileName({ spaceName: "Muller", period: day, format: "pdf" })
    ).toBe("agenda-muller-2026-12-05.pdf")
  })

  test("the extension follows the format", () => {
    expect(nameAs("xlsx")).toBe("agenda-muller-2026-12-05.xlsx")
    expect(nameAs("docx")).toBe("agenda-muller-2026-12-05.docx")
  })

  test("accents, case and punctuation become a clean ASCII slug", () => {
    expect(nameOf("Família Müller")).toBe(
      "agenda-familia-muller-2026-12-05.pdf"
    )
    expect(nameOf("  Ação & Cia. -- São João  ")).toBe(
      "agenda-acao-cia-sao-joao-2026-12-05.pdf"
    )
    expect(nameOf("a/b\\c:d*e?f")).toBe("agenda-a-b-c-d-e-f-2026-12-05.pdf")
    expect(nameOf("../../etc/passwd")).toBe("agenda-etc-passwd-2026-12-05.pdf")
    expect(nameOf("🎉 Festa 🎂")).toBe("agenda-festa-2026-12-05.pdf")
  })

  test("a long name is cut without a dangling dash", () => {
    const name = exportFileName({
      spaceName: `${"a".repeat(39)} bbbbbbbb`,
      period: day,
      format: "pdf",
    })
    expect(name).toBe(`agenda-${"a".repeat(39)}-2026-12-05.pdf`)
    const longest = exportFileName({
      spaceName: "x".repeat(300),
      period: month,
      format: "xlsx",
    })
    expect(longest).toBe(
      `agenda-${"x".repeat(40)}-2026-12-01-a-2026-12-31.xlsx`
    )
  })

  test("nothing usable in the name falls back to a plain 'agenda'", () => {
    for (const spaceName of ["🎉🎉", "", "   ", "---", "日本語"]) {
      expect(exportFileName({ spaceName, period: month, format: "pdf" })).toBe(
        "agenda-2026-12-01-a-2026-12-31.pdf"
      )
    }
    expect(
      exportFileName({ spaceName: "🎉🎉", period: day, format: "docx" })
    ).toBe("agenda-2026-12-05.docx")
  })

  test("letters NFD does not decompose are transliterated", () => {
    expect(nameOf("Straße")).toBe("agenda-strasse-2026-12-05.pdf")
    expect(nameOf("Łódź")).toBe("agenda-lodz-2026-12-05.pdf")
    expect(nameOf("Ørsted")).toBe("agenda-orsted-2026-12-05.pdf")
    expect(nameOf("Đàm Æon Œuvre Þor")).toBe(
      "agenda-dam-aeon-oeuvre-thor-2026-12-05.pdf"
    )
  })
})
