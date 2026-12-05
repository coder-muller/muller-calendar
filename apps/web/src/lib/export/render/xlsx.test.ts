import { describe, expect, test } from "bun:test"

import { CASES, XML_ILLEGAL, makeDocument, unzipText } from "./fixtures"
import { MAX_SHEET_HYPERLINKS, renderXlsx } from "./xlsx"

const decode = (xml: string) =>
  xml
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")

const sharedStrings = (files: Record<string, string>) =>
  [
    ...(files["xl/sharedStrings.xml"] ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g),
  ].map((match) =>
    decode(
      [...match[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)]
        .map((t) => t[1])
        .join("")
    )
  )

describe("renderXlsx", () => {
  for (const { name, shape } of CASES) {
    test(name, async () => {
      const doc = makeDocument({ ...shape, format: "xlsx" })
      const files = unzipText(await renderXlsx(doc))
      const sheet = files["xl/worksheets/sheet1.xml"]
      for (const [path, xml] of Object.entries(files)) {
        if (path.endsWith(".xml") || path.endsWith(".rels")) {
          expect(XML_ILLEGAL.test(xml)).toBe(false)
        }
      }
      // Text never becomes a formula, whatever it starts with.
      expect(sheet).not.toContain("<f>")
      expect(sheet).not.toContain("<f ")
      expect(files["xl/workbook.xml"]).toContain('name="Agenda"')
      // A frozen pane below the header and a filter over the table.
      expect(sheet).toContain('state="frozen"')
      expect(sheet).toContain(`ySplit="${doc.periodLabel === null ? 3 : 4}"`)
      const strings = sharedStrings(files)
      expect(strings).toContain("Muller")
      expect(strings.some((text) => text.includes("Agenda de"))).toBe(false)
      expect(strings.some((text) => text.includes("Gerado em"))).toBe(false)
      expect(strings.some((text) => /\d+ eventos?$/.test(text))).toBe(false)
      if (doc.periodLabel) expect(strings).toContain(doc.periodLabel)
      expect(strings).toContain("Data")
      if (doc.isEmpty) expect(strings).toContain("Nenhum evento neste período.")
      else expect(sheet).toContain("<autoFilter")
      // No string is over Excel's per-cell limit.
      for (const text of strings)
        expect(text.length).toBeLessThanOrEqual(32_767)
    })
  }

  test("formula-looking titles stay shared strings", async () => {
    const doc = makeDocument({
      entries: 4,
      fields: ["title"],
      entry: (i) => ({
        title: [
          '=HYPERLINK("http://x","a")',
          "+55 11 99999-9999",
          "-2+3",
          "@SUM(A1:A9)",
        ][i],
      }),
    })
    const files = unzipText(await renderXlsx(doc))
    const strings = sharedStrings(files)
    for (const title of [
      '=HYPERLINK("http://x","a")',
      "+55 11 99999-9999",
      "-2+3",
      "@SUM(A1:A9)",
    ]) {
      expect(strings).toContain(title)
    }
    const sheet = files["xl/worksheets/sheet1.xml"]
    // Header "Título" is column C after Data and Dia; its cells are t="s".
    for (let row = 5; row <= 8; row++) {
      expect(sheet).toMatch(new RegExp(`<c r="C${row}"[^>]* t="s"`))
    }
  })

  test("dates and times are real values with the right formats", async () => {
    const files = unzipText(
      await renderXlsx(makeDocument({ entries: 2, fields: ["time", "title"] }))
    )
    const sheet = files["xl/worksheets/sheet1.xml"]
    const styles = files["xl/styles.xml"]
    expect(styles).toContain('formatCode="dd/mm/yyyy"')
    expect(styles).toContain('formatCode="hh:mm"')
    // Data (A5) is the day alone: 2026-12-07 is serial 46363, no fraction.
    expect(sheet).toMatch(/<c r="A5"[^>]*><v>46363<\/v>/)
    // Início (C5) keeps the wall clock: 08:00 = .3333…
    expect(sheet).toMatch(/<c r="C5"[^>]*><v>46363\.33/)
  })

  test("each link has its own hyperlink", async () => {
    const doc = makeDocument({
      entries: 2,
      fields: ["title", "links"],
      entry: () => ({
        links: ["https://zoom.us/j/1", "https://meet.google.com/a"],
        linkLabels: ["Zoom", "Google Meet"],
      }),
    })
    const files = unzipText(await renderXlsx(doc))
    const sheet = files["xl/worksheets/sheet1.xml"]
    expect((sheet.match(/<hyperlink /g) ?? []).length).toBe(4)
    const rels = files["xl/worksheets/_rels/sheet1.xml.rels"]
    expect(rels).toContain("https://zoom.us/j/1")
    expect(rels).toContain("https://meet.google.com/a")
    expect(sharedStrings(files)).toContain("Zoom")
  })

  test("a hyperlink longer than Excel allows stays plain text", async () => {
    const url = `https://example.com/${"a".repeat(2100)}`
    const doc = makeDocument({
      entries: 1,
      fields: ["links"],
      entry: () => ({ links: [url], linkLabels: ["Longo"] }),
    })
    const files = unzipText(await renderXlsx(doc))
    expect(files["xl/worksheets/sheet1.xml"]).not.toContain("<hyperlink ")
  })

  test("links past the per-sheet cap stay plain text", async () => {
    const doc = makeDocument({
      entries: 5,
      fields: ["links"],
      entry: () => ({
        links: ["https://zoom.us/j/1"],
        linkLabels: ["Zoom"],
      }),
    })
    const files = unzipText(await renderXlsx(doc, { maxHyperlinks: 3 }))
    const sheet = files["xl/worksheets/sheet1.xml"]
    expect((sheet.match(/<hyperlink /g) ?? []).length).toBe(3)
    expect(MAX_SHEET_HYPERLINKS).toBeLessThan(65_530)
  })

  test("a calendar grouping keeps its group as a column", async () => {
    const doc = makeDocument({
      entries: 6,
      grouping: "calendar",
      fields: ["title"],
    })
    const strings = sharedStrings(unzipText(await renderXlsx(doc)))
    expect(strings).toContain("Calendário")
  })

  test("2,000 events render in a few seconds", async () => {
    const doc = makeDocument({ entries: 2_000, format: "xlsx" })
    const started = performance.now()
    const bytes = await renderXlsx(doc)
    const elapsed = performance.now() - started
    console.log(
      `xlsx 2000 events: ${Math.round(elapsed)} ms, ${bytes.length} bytes`
    )
    expect(elapsed).toBeLessThan(15_000)
  }, 60_000)
})
