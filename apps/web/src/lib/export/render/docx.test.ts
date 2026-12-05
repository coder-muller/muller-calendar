import { describe, expect, test } from "bun:test"

import { renderDocx } from "./docx"
import { CASES, XML_ILLEGAL, makeDocument, unzipText } from "./fixtures"

const decode = (xml: string) =>
  xml
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")

describe("renderDocx", () => {
  for (const layout of ["agenda", "table"] as const) {
    for (const orientation of ["portrait", "landscape"] as const) {
      describe(`${layout}, ${orientation}`, () => {
        for (const { name, shape } of CASES) {
          test(name, async () => {
            const doc = makeDocument({
              ...shape,
              format: "docx",
              layout,
              orientation,
            })
            const files = unzipText(await renderDocx(doc))
            const body = files["word/document.xml"]
            expect(body).toContain(
              orientation === "landscape" ? 'w:orient="landscape"' : "<w:pgSz"
            )
            expect(body).toContain('w:val="Heading1"')
            expect(decode(body)).toContain("Agenda de Muller")
            for (const [path, xml] of Object.entries(files)) {
              if (path.endsWith(".xml") || path.endsWith(".rels")) {
                expect(XML_ILLEGAL.test(xml)).toBe(false)
              }
            }
            // The footer carries the generation line and "Página X de Y".
            const footer =
              Object.entries(files).find(([path]) =>
                /footer\d*\.xml$/.test(path)
              )?.[1] ?? ""
            expect(footer).toContain("PAGE")
            expect(footer).toContain("NUMPAGES")
            expect(decode(footer)).toContain("Gerado em 5 de dezembro")
            if (layout === "table" && !doc.isEmpty)
              expect(body).toContain("<w:tblHeader")
            if (layout === "agenda") expect(body).not.toContain("<w:tblHeader")
          })
        }
      })
    }
  }

  test("links are external hyperlinks", async () => {
    const files = unzipText(
      await renderDocx(makeDocument({ entries: 3, fields: ["title", "links"] }))
    )
    expect(files["word/_rels/document.xml.rels"]).toContain(
      'Target="https://meet.google.com/abc-defg-hij"'
    )
    expect(files["word/_rels/document.xml.rels"]).toContain(
      'TargetMode="External"'
    )
    expect(files["word/document.xml"]).toContain("<w:hyperlink")
  })

  test("a link that is not http(s) is plain text", async () => {
    const doc = makeDocument({
      entries: 1,
      fields: ["title", "links"],
      entry: () => ({ links: ["javascript:alert(1)"], linkLabels: ["x"] }),
    })
    const files = unzipText(await renderDocx(doc))
    expect(files["word/document.xml"]).not.toContain("<w:hyperlink")
    expect(files["word/_rels/document.xml.rels"]).not.toContain("javascript")
  })

  test("headings use real Word styles: calendars are Heading 2, their days Heading 3", async () => {
    const files = unzipText(
      await renderDocx(makeDocument({ entries: 12, grouping: "calendar" }))
    )
    const body = files["word/document.xml"]
    expect(body).toContain('w:val="Heading2"')
    expect(body).toContain('w:val="Heading3"')
    const byDay = unzipText(await renderDocx(makeDocument({ entries: 12 })))[
      "word/document.xml"
    ]
    expect(byDay).toContain('w:val="Heading2"')
    expect(byDay).not.toContain('w:val="Heading3"')
  })

  test("the agenda is a borderless table per day with the time on the left", async () => {
    const body = unzipText(await renderDocx(makeDocument({ entries: 3 })))[
      "word/document.xml"
    ]
    expect(body).toContain("<w:tbl>")
    expect(body).toContain("08:00")
  })

  test("an empty document prints the empty message", async () => {
    const body = unzipText(await renderDocx(makeDocument({ entries: 0 })))[
      "word/document.xml"
    ]
    expect(decode(body)).toContain("Nenhum evento neste período.")
    expect(body).not.toContain("<w:tbl>")
  })

  test("2,000 events render in a few seconds", async () => {
    // Sequential on purpose: each timing must be of one export alone.
    for (const layout of ["agenda", "table"] as const) {
      const doc = makeDocument({ entries: 2_000, layout, format: "docx" })
      const started = performance.now()
      // oxlint-disable-next-line no-await-in-loop
      const bytes = await renderDocx(doc)
      const elapsed = performance.now() - started
      console.log(
        `docx ${layout} 2000 events: ${Math.round(elapsed)} ms, ${bytes.length} bytes`
      )
      expect(elapsed).toBeLessThan(15_000)
    }
  }, 60_000)

  test("a crowded portrait table keeps every column above the floor", async () => {
    const doc = makeDocument({
      format: "docx",
      layout: "table",
      grouping: "none",
      orientation: "portrait",
    })
    const body = unzipText(await renderDocx(doc))["word/document.xml"]
    const grid = body.match(/<w:tblGrid>[\s\S]*?<\/w:tblGrid>/)![0]
    const widths = [...grid.matchAll(/w:w="(\d+)"/g)].map((m) => +m[1])
    // Data, Horário, Título, Calendário, Descrição, Links, Repete, Duração, Criado por
    expect(widths).toHaveLength(9)
    for (const width of widths.slice(2))
      expect(width).toBeGreaterThanOrEqual(800)
    // The heavy columns stay the widest of the flexible ones.
    expect(widths[2]).toBeGreaterThan(widths[3])
    expect(widths[4]).toBeGreaterThan(widths[2])
    expect(widths.reduce((a, b) => a + b, 0)).toBe(9_638)
  })
})
