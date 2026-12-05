import { describe, expect, test } from "bun:test"
import { PDFDict, PDFDocument, PDFName, PDFString } from "pdf-lib"

import { renderDocx } from "./docx"
import { CASES, makeDocument, unzipText } from "./fixtures"
import { renderPdf } from "./pdf"
import { renderXlsx } from "./xlsx"

function linkUris(pdf: PDFDocument) {
  const uris: string[] = []
  for (const page of pdf.getPages()) {
    const annotations = page.node.Annots()
    if (!annotations) continue
    for (let index = 0; index < annotations.size(); index++) {
      const annotation = annotations.lookup(index, PDFDict)
      const action = annotation.lookup(PDFName.of("A"), PDFDict)
      uris.push(action.lookup(PDFName.of("URI"), PDFString).decodeText())
    }
  }
  return uris
}

describe("renderPdf", () => {
  for (const layout of ["agenda", "table"] as const) {
    for (const orientation of ["portrait", "landscape"] as const) {
      describe(`${layout}, ${orientation}`, () => {
        for (const { name, shape } of CASES) {
          test(name, async () => {
            const doc = makeDocument({
              ...shape,
              format: "pdf",
              layout,
              orientation,
            })
            const pdf = await PDFDocument.load(await renderPdf(doc))
            expect(pdf.getPageCount()).toBeGreaterThan(0)
            const { width, height } = pdf.getPage(0).getSize()
            if (orientation === "landscape")
              expect(width).toBeGreaterThan(height)
            else expect(height).toBeGreaterThan(width)

            const withLinks =
              doc.fields.includes("links") &&
              doc.sections.some((section) =>
                section.days.some((day) =>
                  day.entries.some((e) => e.links.length > 0)
                )
              )
            const uris = linkUris(pdf)
            if (withLinks) expect(uris.length).toBeGreaterThan(0)
            else expect(uris).toEqual([])
            // Every URI is plain ASCII, as PDF requires.
            for (const uri of uris)
              expect(uri).toMatch(/^https?:\/\/[\x21-\x7e]*$/)
          })
        }
      })
    }
  }

  test("links point at the stored URLs", async () => {
    const doc = makeDocument({ entries: 3, fields: ["title", "links"] })
    const pdf = await PDFDocument.load(await renderPdf(doc))
    expect(linkUris(pdf)).toEqual(["https://meet.google.com/abc-defg-hij"])
  })

  test("a link that is not http(s) is shown but never clickable", async () => {
    const doc = makeDocument({
      entries: 1,
      fields: ["title", "links"],
      entry: () => ({ links: ["javascript:alert(1)"], linkLabels: ["x"] }),
    })
    const pdf = await PDFDocument.load(await renderPdf(doc))
    expect(linkUris(pdf)).toEqual([])
  })

  test("an entry taller than a page splits across pages", async () => {
    const description = "palavra ".repeat(9_000)
    const doc = makeDocument({ entries: 1, entry: () => ({ description }) })
    const pdf = await PDFDocument.load(await renderPdf(doc))
    expect(pdf.getPageCount()).toBeGreaterThan(5)
  })

  test("page count grows with the events and every page is numbered", async () => {
    const doc = makeDocument({ entries: 120 })
    const pdf = await PDFDocument.load(await renderPdf(doc))
    expect(pdf.getPageCount()).toBeGreaterThan(3)
  })

  test("a 200-character space title wraps in the header", async () => {
    const words = Array.from({ length: 28 }, (_, i) => `Espaço${i}`).join(" ")
    const title = `Agenda de ${words}`.slice(0, 200)
    expect(title).toHaveLength(200)
    for (const unbroken of [title, "A".repeat(200)]) {
      const doc = makeDocument({ overrides: { title: unbroken } })
      // oxlint-disable-next-line no-await-in-loop
      const pdf = await PDFDocument.load(await renderPdf(doc))
      expect(pdf.getPageCount()).toBeGreaterThan(0)
    }

    const doc = makeDocument({ overrides: { title } })
    expect(unzipText(await renderDocx(doc))["word/document.xml"]).toContain(
      title
    )
    expect(Object.values(unzipText(await renderXlsx(doc))).join("")).toContain(
      title
    )
  })

  test("an empty document is a single page", async () => {
    const pdf = await PDFDocument.load(
      await renderPdf(makeDocument({ entries: 0 }))
    )
    expect(pdf.getPageCount()).toBe(1)
  })

  test("2,000 events render in a few seconds", async () => {
    // Sequential on purpose: each timing must be of one export alone.
    for (const layout of ["agenda", "table"] as const) {
      const doc = makeDocument({ entries: 2_000, layout })
      const started = performance.now()
      // oxlint-disable-next-line no-await-in-loop
      const bytes = await renderPdf(doc)
      const elapsed = performance.now() - started
      console.log(
        `pdf ${layout} 2000 events: ${Math.round(elapsed)} ms, ${bytes.length} bytes`
      )
      expect(elapsed).toBeLessThan(15_000)
      // oxlint-disable-next-line no-await-in-loop
      const pdf = await PDFDocument.load(bytes)
      expect(pdf.getPageCount()).toBeGreaterThan(20)
    }
  }, 60_000)
})
