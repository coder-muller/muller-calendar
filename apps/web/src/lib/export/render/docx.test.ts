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

const ONE_DAY = {
  periodLabel: null,
  dateTitle: { label: "Quarta-feira, 9 de dezembro", isToday: false },
}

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
            expect(decode(body)).toContain("Muller")
            for (const [path, xml] of Object.entries(files)) {
              if (path.endsWith(".xml") || path.endsWith(".rels")) {
                expect(XML_ILLEGAL.test(xml)).toBe(false)
              }
            }
            // The footer carries only "Página X de Y".
            const footer =
              Object.entries(files).find(([path]) =>
                /footer\d*\.xml$/.test(path)
              )?.[1] ?? ""
            expect(footer).toContain("PAGE")
            expect(footer).toContain("NUMPAGES")
            expect(decode(footer)).not.toContain("Gerado em")
            expect(decode(body)).not.toContain("Agenda de")
            if (layout === "table" && !doc.isEmpty)
              expect(body).toContain("<w:tblHeader")
            if (layout === "agenda") expect(body).not.toContain("<w:tblHeader")
          })
        }
      })
    }
  }

  for (const layout of ["agenda", "table"] as const) {
    for (const grouping of ["day", "calendar", "none"] as const) {
      test(`a single day leads with its date (${layout}, ${grouping})`, async () => {
        const doc = makeDocument({
          entries: 1,
          layout,
          grouping,
          overrides: ONE_DAY,
        })
        const dayHeading = doc.sections[0]?.days[0]?.heading
        const entry = doc.sections[0]?.days[0]?.entries[0]
        const body = decode(
          unzipText(await renderDocx(doc))["word/document.xml"]
        )
        expect(body.split(ONE_DAY.dateTitle.label)).toHaveLength(2)
        if (dayHeading) expect(body).not.toContain(dayHeading)
        expect(body).not.toContain(entry?.dateLabel ?? "?")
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

  for (const layout of ["agenda", "table"] as const) {
    test(`the ${layout} header is the space name and the period, nothing else`, async () => {
      const body = decode(
        unzipText(await renderDocx(makeDocument({ layout })))[
          "word/document.xml"
        ]
      )
      expect(body).toContain("7 de dezembro a 3 de janeiro de 2027")
      expect(body).not.toContain("Gerado em")
      expect(body).not.toContain("Agenda de")
    })
  }

  test("the period is omitted for a single-day document", async () => {
    const files = unzipText(
      await renderDocx(makeDocument({ overrides: { periodLabel: null } }))
    )
    const body = decode(files["word/document.xml"])
    expect(body).not.toContain("de janeiro de 2027")
    expect(body).toContain("Muller")
    // The rule under the header moves to the title.
    expect(files["word/document.xml"]).toMatch(
      /<w:pBdr><w:bottom[^>]*\/><\/w:pBdr>/
    )
  })

  for (const layout of ["agenda", "table"] as const) {
    test(`the ${layout} prints only the start time`, async () => {
      const body = decode(
        unzipText(await renderDocx(makeDocument({ layout, entries: 3 })))[
          "word/document.xml"
        ]
      )
      expect(body).toContain("08:00")
      expect(body).not.toMatch(/\d{2}:\d{2}\s*[–-]\s*\d{2}:\d{2}/)
      expect(body).not.toContain("09:30")
    })
  }

  test("table descriptions keep their typed lines and are never truncated", async () => {
    const long = "palavra ".repeat(300).trim()
    const doc = makeDocument({
      layout: "table",
      entries: 1,
      fields: ["title", "description"],
      entry: () => ({ description: `linha um\nlinha dois\n${long}` }),
    })
    const body = decode(unzipText(await renderDocx(doc))["word/document.xml"])
    expect(body).toContain(">linha um</w:t>")
    expect(body).toContain(">linha dois</w:t>")
    expect(body).toContain(long)
    expect(body).not.toContain("…")
  })

  test("a table title is never truncated", async () => {
    const title = "Audiência de instrução e julgamento ".repeat(8).trim()
    const body = decode(
      unzipText(
        await renderDocx(
          makeDocument({
            layout: "table",
            entries: 1,
            entry: () => ({ title }),
          })
        )
      )["word/document.xml"]
    )
    expect(body).toContain(title)
    expect(body).not.toContain("…")
  })

  test("the links column shows the short text, as a hyperlink", async () => {
    const doc = makeDocument({
      layout: "table",
      entries: 1,
      fields: ["title", "links"],
      entry: () => ({
        links: ["https://eproc1g.tjrs.jus.br/eproc/processo/123?x=1"],
        linkLabels: ["eproc1g.tjrs.jus.br"],
        linkTexts: ["eproc1g.tjrs.jus.br · Proc. 123"],
      }),
    })
    const files = unzipText(await renderDocx(doc))
    const body = decode(files["word/document.xml"])
    expect(body).toContain(">eproc1g.tjrs.jus.br · Proc. 123</w:t>")
    expect(body).not.toContain("/eproc/processo")
    expect(files["word/_rels/document.xml.rels"]).toContain(
      "https://eproc1g.tjrs.jus.br/eproc/processo/123?x=1"
    )
  })

  test("the agenda shows a link's short text, never a label before it", async () => {
    const doc = makeDocument({
      layout: "agenda",
      entries: 1,
      fields: ["title", "links"],
      entry: () => ({
        links: [
          "https://eproc1g.tjrs.jus.br/eproc/processo/123",
          "https://exemplo.com/pagina",
        ],
        linkLabels: ["eproc1g.tjrs.jus.br", "exemplo.com"],
        linkTexts: [
          "eproc1g.tjrs.jus.br · Proc. 123",
          "https://exemplo.com/pagina",
        ],
      }),
    })
    const body = decode(unzipText(await renderDocx(doc))["word/document.xml"])
    expect(body).toContain(">eproc1g.tjrs.jus.br · Proc. 123</w:t>")
    expect(body).toContain(">https://exemplo.com/pagina</w:t>")
    expect(body).not.toContain(" — ")
  })

  test("table rows may break across pages; the header row repeats", async () => {
    const body = unzipText(
      await renderDocx(makeDocument({ layout: "table", entries: 4 }))
    )["word/document.xml"]
    expect(body).toContain("<w:tblHeader")
    // Only the header and the band rows are kept whole.
    const rows = body.match(/<w:tr>[\s\S]*?<\/w:tr>/g) ?? []
    const dataRows = rows.filter((row) => !row.includes("<w:gridSpan"))
    expect(dataRows.length).toBeGreaterThan(1)
    for (const row of dataRows.slice(1))
      expect(row).not.toContain("<w:cantSplit")
  })

  test("agenda entries of a day are separated by a light rule, not the last", async () => {
    const body = unzipText(
      await renderDocx(
        makeDocument({
          entries: 3,
          entry: () => ({ startCell: "2026-12-07T08:00" }),
        })
      )
    )["word/document.xml"]
    const rules =
      body.match(/<w:bottom w:val="single" w:color="E5E5E5" w:sz="4"/g) ?? []
    // Two cells per entry, rules on all but the last entry.
    expect(rules.length).toBe(4)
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
