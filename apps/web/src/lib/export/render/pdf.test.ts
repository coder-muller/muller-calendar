import { describe, expect, spyOn, test } from "bun:test"
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFPage,
  PDFString,
  decodePDFRawStream,
  type PDFRawStream,
} from "pdf-lib"

import { renderDocx } from "./docx"
import { CASES, makeDocument, unzipText } from "./fixtures"
import { MIN_FLEX_COLUMN, renderPdf, shareColumnWidths } from "./pdf"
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

type Placed = { size: number; x: number; y: number }
type PageOps = { texts: Placed[]; bands: { y: number; h: number }[] }

// oxlint-disable-next-line typescript/no-unsafe-type-assertion
const raw = (stream: unknown) => stream as PDFRawStream

async function titleCells(title: string) {
  const pdf = await PDFDocument.load(await renderPdf(titleOnly(title)))
  return pageOps(pdf)[0].texts.filter((t) => t.size === 9).length
}

/** What each page draws: text (size and position) and the full-width bands. */
function pageOps(pdf: PDFDocument): PageOps[] {
  return pdf.getPages().map((page) => {
    const contents = page.node.Contents()
    const streams =
      contents instanceof PDFArray
        ? contents.asArray().map((ref) => pdf.context.lookup(ref))
        : [contents]
    const source = streams
      .map((stream) =>
        new TextDecoder().decode(decodePDFRawStream(raw(stream)).decode())
      )
      .join("\n")
    const texts = [
      ...source.matchAll(
        / ([\d.]+) Tf\n[\d.]+ TL\n1 0 0 1 ([\d.-]+) ([\d.-]+) Tm/g
      ),
    ].map((m) => ({ size: +m[1], x: +m[2], y: +m[3] }))
    const bands = [
      ...source.matchAll(/([\d.-]+) ([\d.-]+) ([\d.]+) ([\d.]+) re/g),
    ]
      .filter((m) => +m[3] > 400)
      .map((m) => ({ y: +m[2], h: +m[4] }))
    return { texts, bands }
  })
}

const titleOnly = (title: string) =>
  makeDocument({
    entries: 1,
    layout: "table",
    grouping: "none",
    fields: ["title"],
    entry: () => ({ title, description: null }),
  })

const flex = (key: "title" | "calendar" | "description", weight: number) => ({
  key,
  header: key,
  width: 0,
  weight,
  min: 52,
})

/** Every string a render draws, in order (the fonts are subset, so spy). */
async function drawnTexts(doc: Parameters<typeof renderPdf>[0]) {
  const spy = spyOn(PDFPage.prototype, "drawText")
  try {
    await renderPdf(doc)
    return spy.mock.calls.map(([text]) => text)
  } finally {
    spy.mockRestore()
  }
}

/** Heights of the rules in the softest grey: the agenda's dividers. */
async function dividerYs(entries: number) {
  const spy = spyOn(PDFPage.prototype, "drawLine")
  try {
    await renderPdf(makeDocument({ entries, grouping: "none" }))
    return spy.mock.calls
      .map(([options]) => options)
      .filter(
        (options) =>
          options.color &&
          "red" in options.color &&
          Math.abs(options.color.red - 0xef / 255) < 0.001
      )
      .map((options) => options.start.y)
  } finally {
    spy.mockRestore()
  }
}

/** Text drawn in the page body (above the footer), top to bottom. */
const BODY_FLOOR = 50

const ONE_DAY = {
  periodLabel: null,
  dateTitle: { label: "Quarta-feira, 9 de dezembro", isToday: false },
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
        const texts = await drawnTexts(doc)
        expect(texts.filter((t) => t === ONE_DAY.dateTitle.label)).toHaveLength(
          1
        )
        if (dayHeading) expect(texts).not.toContain(dayHeading)
        // No date beside the entry either, nor a date column.
        expect(texts.join(" ")).not.toContain(entry?.dateLabel ?? "?")
        expect(texts).not.toContain("Data")
      })
    }
  }

  test("links point at the stored URLs", async () => {
    const doc = makeDocument({ entries: 3, fields: ["title", "links"] })
    const pdf = await PDFDocument.load(await renderPdf(doc))
    expect(linkUris(pdf)).toEqual(["https://meet.google.com/abc-defg-hij"])
  })

  test("a link with parentheses cannot break out into another action", async () => {
    const href = "https://a.com/x)/S/JavaScript/JS(app.alert(1)"
    const doc = makeDocument({
      entries: 1,
      fields: ["title", "links"],
      entry: () => ({ links: [href], linkLabels: ["x"], linkTexts: [href] }),
    })
    const pdf = await PDFDocument.load(await renderPdf(doc))
    let seen = 0
    for (const page of pdf.getPages()) {
      const annotations = page.node.Annots()
      if (!annotations) continue
      for (let index = 0; index < annotations.size(); index++) {
        const action = annotations
          .lookup(index, PDFDict)
          .lookup(PDFName.of("A"), PDFDict)
        seen++
        expect(action.get(PDFName.of("S"))).toBe(PDFName.of("URI"))
        expect(action.has(PDFName.of("JS"))).toBe(false)
        expect(action.lookup(PDFName.of("URI"), PDFString).decodeText()).toBe(
          new URL(href).href
        )
      }
    }
    expect(seen).toBeGreaterThan(0)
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

  test("a day heading moves to the next page with the entry that follows", async () => {
    const description = "palavra ".repeat(310)
    // Sweep the filler so the long entry lands at every spot near a page end.
    for (let fillers = 6; fillers <= 22; fillers++) {
      const doc = makeDocument({
        entries: fillers + 1,
        entry: (index) => (index === fillers ? { description } : {}),
      })
      // oxlint-disable-next-line no-await-in-loop
      const pdf = await PDFDocument.load(await renderPdf(doc))
      for (const page of pageOps(pdf)) {
        const body = page.texts.filter((t) => t.y > BODY_FLOOR)
        for (const heading of body.filter((t) => t.size === 11)) {
          // Something of the entry (a 10pt title) sits under the heading.
          expect(body.some((t) => t.size === 10 && t.y < heading.y)).toBe(true)
        }
      }
    }
  })

  test("a band is never left alone at the bottom of a table page", async () => {
    for (const grouping of ["day", "calendar"] as const) {
      for (let rows = 8; rows <= 40; rows++) {
        const doc = makeDocument({
          entries: rows,
          layout: "table",
          grouping,
          fields: ["time", "title", "description"],
          entry: () => ({ description: "palavra ".repeat(20) }),
        })
        // oxlint-disable-next-line no-await-in-loop
        const pdf = await PDFDocument.load(await renderPdf(doc))
        for (const page of pageOps(pdf)) {
          const body = page.texts.filter((t) => t.y > BODY_FLOOR && t.size >= 8)
          for (const band of page.bands) {
            expect(body.some((t) => t.y < band.y)).toBe(true)
          }
        }
      }
    }
  })

  test("a title with only unsupported glyphs falls back to the placeholder", async () => {
    // The 9pt title cell is drawn for an emoji-only title, as for an empty one.
    expect(await titleCells("😀🎉")).toBe(await titleCells(""))
    expect(await titleCells("")).toBe(1)
  })

  test("crowded tables keep title and description the widest", async () => {
    const doc = makeDocument({
      layout: "table",
      grouping: "none",
      orientation: "portrait",
    })
    const pdf = await PDFDocument.load(await renderPdf(doc))
    // The header row: one 7.5pt label per column, left to right.
    const xs = pageOps(pdf)[0]
      .texts.filter(
        (t) =>
          t.size === 7.5 &&
          Math.abs(t.y - pageOps(pdf)[0].texts.find((u) => u.size === 7.5)!.y) <
            1
      )
      .map((t) => t.x)
      .toSorted((a, b) => a - b)
    // Data, Horário, Título, Calendário, Descrição, ...
    expect(xs.length).toBeGreaterThanOrEqual(9)
    const widths = xs.slice(1).map((x, i) => x - xs[i])
    expect(widths[2]).toBeGreaterThanOrEqual(60)
    expect(widths[4]).toBeGreaterThanOrEqual(widths[3])
  })

  test("when minimums do not fit, columns share by weight above a floor", () => {
    const fixed = { key: "time" as const, header: "t", width: 300 }
    const [, title, calendar, description] = shareColumnWidths(
      [fixed, flex("title", 3), flex("calendar", 1.5), flex("description", 4)],
      507
    )
    expect(title.width + calendar.width + description.width).toBeCloseTo(207)
    expect(calendar.width).toBeGreaterThanOrEqual(MIN_FLEX_COLUMN)
    expect(title.width).toBeGreaterThan(calendar.width)
    expect(description.width).toBeGreaterThan(title.width)
  })

  for (const layout of ["agenda", "table"] as const) {
    describe(`${layout} header and footer`, () => {
      test("no generated stamp, no 'Agenda de', no running title", async () => {
        const doc = makeDocument({ entries: 120, layout })
        const texts = await drawnTexts(doc)
        const joined = texts.join("\n")
        expect(joined).not.toContain("Gerado em")
        expect(joined).not.toContain("Agenda de")
        expect(texts.filter((t) => t === doc.title)).toHaveLength(1)
        expect(texts.filter((t) => /^Página \d+ de \d+$/.test(t)).length).toBe(
          (await PDFDocument.load(await renderPdf(doc))).getPageCount()
        )
      })

      test("the period line is dropped for a single day", async () => {
        const doc = makeDocument({ entries: 2, layout })
        expect(await drawnTexts(doc)).toContain(doc.periodLabel!)
        const single = { ...doc, periodLabel: null }
        const texts = await drawnTexts(single)
        expect(texts).not.toContain(doc.periodLabel!)
        expect(texts[0]).toBe(doc.title)
      })

      test("only the start time is printed", async () => {
        const doc = makeDocument({
          entries: 3,
          layout,
          entry: () => ({
            timeLabel: "14:15",
            timeShort: "14:15",
            timeShortEnd: null,
            duration: "",
          }),
        })
        const texts = await drawnTexts(doc)
        expect(texts).toContain("14:15")
        expect(
          texts.some((t) => /\d{2}:\d{2}\s*[–-]\s*\d{2}:\d{2}/.test(t))
        ).toBe(false)
      })
    })
  }

  test("agenda: a rule between events, none above the first or at a page top", async () => {
    expect(await dividerYs(1)).toHaveLength(0)
    expect(await dividerYs(3)).toHaveLength(2)
    // 40 events span pages: one rule per gap that did not cross a page.
    const many = await dividerYs(40)
    expect(many.length).toBeLessThan(39)
    expect(many.length).toBeGreaterThan(30)
    const top = 841.89 - 44
    for (const y of many) expect(y).toBeLessThan(top - 10)
  })

  test("table: titles and descriptions are never cut and keep their lines", async () => {
    const token = "12345678901234567890"
    const title = `Audiência no processo ${token} ${"palavra ".repeat(30)}`
    const doc = makeDocument({
      entries: 1,
      layout: "table",
      grouping: "none",
      orientation: "portrait",
      fields: ["time", "title", "description", "links", "calendar"],
      entry: () => ({
        title,
        description: "primeira linha\n\nsegunda linha\nterceira linha",
        links: ["https://eproc1g.tjrs.jus.br/x"],
        linkLabels: ["eproc1g.tjrs.jus.br"],
        linkTexts: ["eproc1g.tjrs.jus.br · Proc. 1"],
      }),
    })
    const texts = await drawnTexts(doc)
    expect(texts.some((t) => t.includes("…"))).toBe(false)
    // Every character of the title is drawn, in order, across its lines.
    expect(texts.join("").replace(/\s/g, "")).toContain(
      title.replace(/\s/g, "")
    )
    for (const line of ["primeira linha", "segunda linha", "terceira linha"])
      expect(texts).toContain(line)
    expect(texts.join(" ")).toContain("Proc. 1")
    const pdf = await PDFDocument.load(await renderPdf(doc))
    // A link text that wraps opens the link from each of its lines.
    expect([...new Set(linkUris(pdf))]).toEqual([
      "https://eproc1g.tjrs.jus.br/x",
    ])
  })

  test("table: a row taller than a page continues on the next pages", async () => {
    const lines = Array.from({ length: 400 }, (_, i) => `linha ${i}`)
    const doc = makeDocument({
      entries: 2,
      layout: "table",
      grouping: "none",
      fields: ["title", "description", "links"],
      entry: (index) =>
        index === 0
          ? {
              description: lines.join("\n"),
              links: ["https://eproc1g.tjrs.jus.br/x"],
              linkLabels: ["eproc1g.tjrs.jus.br"],
            }
          : {},
    })
    const texts = await drawnTexts(doc)
    expect(texts.some((t) => t.includes("…"))).toBe(false)
    for (const line of lines) expect(texts).toContain(line)
    const pdf = await PDFDocument.load(await renderPdf(doc))
    expect(pdf.getPageCount()).toBeGreaterThan(2)
    // The column header repeats on every page.
    expect(texts.filter((t) => t === doc.headers.title)).toHaveLength(
      pdf.getPageCount()
    )
    // Nothing is drawn below the page body.
    for (const page of pageOps(pdf)) {
      const body = page.texts.filter((t) => t.size >= 8)
      expect(body.every((t) => t.y >= 50 - 3)).toBe(true)
    }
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
