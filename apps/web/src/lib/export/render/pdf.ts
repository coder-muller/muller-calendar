import fontkit from "@pdf-lib/fontkit"
import {
  PDFDocument,
  PDFString,
  PageSizes,
  rgb,
  type Color,
  type PDFFont,
  type PDFPage,
} from "pdf-lib"

import type {
  ExportCalendar,
  ExportDay,
  ExportDocument,
  ExportEntry,
  ExportSection,
} from "../document"
import type { ExportField } from "../options"
import { loadPdfFonts, type PdfFontBytes } from "./fonts"
import { CALENDAR_SHADES, hexToUnit, PRINT } from "./palette"
import { TextKit } from "./pdf-text"
import { safeHref, sanitizeLine, sanitizeText } from "./text"

export type PdfRenderOptions = {
  /** The TTF bytes to embed; defaults to the bundled Funnel Sans / Geist Mono. */
  fonts?: PdfFontBytes
}

const color = (hex: string): Color => {
  const [r, g, b] = hexToUnit(hex)
  return rgb(r, g, b)
}

const INK = color(PRINT.ink)
const BODY = color(PRINT.body)
const MUTED = color(PRINT.muted)
const FAINT = color(PRINT.faint)
const HAIR = color(PRINT.hair)
const SOFT_HAIR = color("#efefef")
const BAND = color(PRINT.band)
const BAND_STRONG = color(PRINT.bandStrong)
const PILL = color("#ececec")
const LINK = color(PRINT.link)

const SECTION_BAND = 22
const DAY_BAND = 18
const EMPTY_DAY_ROW = 20

const FOOTER_BASELINE = 26
const BODY_BOTTOM = 50

/** Space around a table row's text, and the height of one line of it. */
const ROW_PAD = 6
const ROW_LEAD = 11.5
/** A blank line typed in a description is only a small gap. */
const BLANK_LEAD = 5
const TABLE_HEADER = 20.5
/** The least of a split row that must fit under a page's top: three lines. */
const SPLIT_KEEP = ROW_PAD * 2 + ROW_LEAD * 3

/** Agenda: the rule between two events of a day, and the air around it. */
const DIVIDER_BEFORE = 9
const DIVIDER_AFTER = 15
const DIVIDER = DIVIDER_BEFORE + DIVIDER_AFTER + 0.5

type Fonts = { regular: PDFFont; semibold: PDFFont; mono: PDFFont }

type Line = {
  text: string
  font: PDFFont
  size: number
  lead: number
  color: Color
  /** Space left above the line. */
  gap: number
  url?: string
}

/** Renders the document as an A4 PDF: agenda or table, portrait or landscape. */
export async function renderPdf(
  doc: ExportDocument,
  options: PdfRenderOptions = {}
): Promise<Uint8Array> {
  const bytes = options.fonts ?? (await loadPdfFonts())
  const pdf = await PDFDocument.create({ updateMetadata: false })
  pdf.registerFontkit(fontkit)
  const fonts: Fonts = {
    regular: await pdf.embedFont(bytes.regular, { subset: true }),
    semibold: await pdf.embedFont(bytes.semibold, { subset: true }),
    mono: await pdf.embedFont(bytes.mono, { subset: true }),
  }
  const kit = new TextKit()

  pdf.setTitle(kit.clean(sanitizeLine(doc.title), fonts.regular) || "Agenda")
  pdf.setProducer("Agora")
  pdf.setCreator("Agora")
  const now = new Date()
  pdf.setCreationDate(now)
  pdf.setModificationDate(now)

  const [short, long] = PageSizes.A4
  const size: [number, number] =
    doc.orientation === "landscape" ? [long, short] : [short, long]
  const writer = new Writer(pdf, fonts, kit, size, doc)
  writer.header()
  if (doc.isEmpty) writer.emptyMessage()
  else if (doc.layout === "table") writer.table()
  else writer.agenda()
  writer.footers()
  return pdf.save()
}

const make = (
  text: string,
  font: PDFFont,
  size: number,
  lead: number,
  fill: Color,
  gap = 0
): Line => ({ text, font, size, lead, color: fill, gap })

class Writer {
  readonly margin: number
  private page: PDFPage
  private y = 0
  private atTop = true
  private readonly top: number
  private readonly width: number
  private readonly calendars = new Map<string, ExportCalendar>()
  private onNewPage: (() => void) | null = null

  private readonly pdf: PDFDocument
  private readonly fonts: Fonts
  private readonly kit: TextKit
  private readonly size: [number, number]
  private readonly doc: ExportDocument

  constructor(
    pdf: PDFDocument,
    fonts: Fonts,
    kit: TextKit,
    size: [number, number],
    doc: ExportDocument
  ) {
    this.pdf = pdf
    this.fonts = fonts
    this.kit = kit
    this.size = size
    this.doc = doc
    this.margin = size[0] > size[1] ? 40 : 44
    this.width = size[0] - this.margin * 2
    this.top = size[1] - this.margin
    this.page = pdf.addPage(size)
    this.y = this.top
    for (const calendar of doc.calendars)
      this.calendars.set(calendar.id, calendar)
  }

  // -- primitives -----------------------------------------------------------

  private clean(text: string, font: PDFFont) {
    return this.kit.clean(text, font)
  }

  private text(
    text: string,
    x: number,
    baseline: number,
    font: PDFFont,
    size: number,
    fill: Color
  ) {
    if (text)
      this.page.drawText(text, { x, y: baseline, size, font, color: fill })
  }

  private rule(
    y: number,
    fill: Color,
    thickness = 0.5,
    x = 0,
    width = this.width
  ) {
    this.page.drawLine({
      start: { x: this.margin + x, y },
      end: { x: this.margin + x + width, y },
      thickness,
      color: fill,
    })
  }

  private dot(x: number, y: number, calendarId: string | null, radius = 2.7) {
    const calendar = calendarId ? this.calendars.get(calendarId) : undefined
    const shade = CALENDAR_SHADES[calendar?.color ?? "stone"]
    this.page.drawCircle({ x, y, size: radius, color: color(shade.ink) })
  }

  private pill(label: string, x: number, baseline: number) {
    const size = 7
    const font = this.fonts.semibold
    const textWidth = this.kit.width(font, size, label)
    const w = textWidth + 10
    const h = 11
    const r = h / 2
    const top = baseline + h - 3
    this.page.drawSvgPath(
      `M ${r} 0 H ${w - r} A ${r} ${r} 0 0 1 ${w - r} ${h} H ${r} A ${r} ${r} 0 0 1 ${r} 0 Z`,
      { x, y: top, color: PILL, borderWidth: 0 }
    )
    this.text(label, x + 5, baseline, font, size, INK)
    return w
  }

  private link(
    url: string,
    x: number,
    baseline: number,
    width: number,
    size: number
  ) {
    const href = safeHref(url)
    if (!href) return
    const annotation = this.pdf.context.obj({
      Type: "Annot",
      Subtype: "Link",
      Rect: [x, baseline - size * 0.25, x + width, baseline + size * 0.95],
      Border: [0, 0, 0],
      A: { Type: "Action", S: "URI", URI: PDFString.of(escapePdfString(href)) },
    })
    this.page.node.addAnnot(this.pdf.context.register(annotation))
  }

  /** Baseline of a line of `size` centred in `lead`, measured from its top. */
  private baselineIn(top: number, lead: number, size: number) {
    return top - (lead - size) / 2 - size * 0.78
  }

  // -- pages ----------------------------------------------------------------

  private newPage() {
    this.page = this.pdf.addPage(this.size)
    this.atTop = true
    this.y = this.top
    this.onNewPage?.()
  }

  private ensure(height: number) {
    if (this.y - height >= BODY_BOTTOM) return
    // Already at the top of a fresh page: nothing more to gain by moving.
    if (this.atTop && this.y >= this.top) return
    this.newPage()
  }

  private pageBody() {
    return this.top - BODY_BOTTOM
  }

  private advance(height: number) {
    this.y -= height
    this.atTop = false
  }

  /** Spacing that is dropped at the top of a page. */
  private space(height: number) {
    if (!this.atTop) this.y -= height
  }

  // -- header, empty state, footers ----------------------------------------

  header() {
    const { fonts, kit, doc } = this
    const title = kit.wrap(
      fonts.semibold,
      18,
      this.clean(sanitizeLine(doc.title), fonts.semibold) || "Agenda",
      this.width
    )
    for (const line of kit.clamp(fonts.semibold, 18, title, 3, this.width)) {
      this.text(line, this.margin, this.y - 18, fonts.semibold, 18, INK)
      this.advance(23)
    }
    if (doc.periodLabel) {
      const period = kit.fit(
        fonts.regular,
        10,
        this.clean(sanitizeLine(doc.periodLabel), fonts.regular),
        this.width
      )
      this.advance(1)
      this.text(period, this.margin, this.y - 10, fonts.regular, 10, MUTED)
      this.advance(15)
    }
    if (doc.dateTitle) {
      // One day: its date leads, right under the title, with room below.
      const label = kit.fit(
        fonts.semibold,
        13,
        this.clean(sanitizeLine(doc.dateTitle.label), fonts.semibold),
        this.width - 50
      )
      this.advance(3)
      const baseline = this.y - 13
      this.text(label, this.margin, baseline, fonts.semibold, 13, INK)
      if (doc.dateTitle.isToday) {
        const width = kit.width(fonts.semibold, 13, label)
        this.pill("Hoje", this.margin + width + 8, baseline + 1)
      }
      this.advance(17)
    }
    this.advance(6)
    this.rule(this.y, HAIR, 0.75)
    this.advance(doc.dateTitle ? 24 : 14)
    this.atTop = true
  }

  /** A day's own heading, band or date, unless the file is that one day. */
  private dayHeaded(day: ExportDay) {
    return day.heading !== null && this.doc.dateTitle === null
  }

  /** Entries carry their date only when nothing above them says it. */
  private dated(day: ExportDay) {
    return day.heading === null && this.doc.dateTitle === null
  }

  emptyMessage() {
    const message = this.clean(
      sanitizeLine(this.doc.emptyMessage),
      this.fonts.regular
    )
    this.text(message, this.margin, this.y - 10, this.fonts.regular, 10, MUTED)
  }

  footers() {
    const { fonts, kit } = this
    const pages = this.pdf.getPages()
    pages.forEach((page, index) => {
      const label = `Página ${index + 1} de ${pages.length}`
      const labelWidth = kit.width(fonts.regular, 7.5, label)
      page.drawText(label, {
        x: this.margin + this.width - labelWidth,
        y: FOOTER_BASELINE,
        size: 7.5,
        font: fonts.regular,
        color: FAINT,
      })
    })
  }

  // -- headings shared by both layouts -------------------------------------

  private sectionHeading(section: ExportSection, keep: number) {
    const { fonts, kit } = this
    const name = kit.fit(
      fonts.semibold,
      13,
      this.clean(sanitizeLine(section.heading ?? ""), fonts.semibold),
      this.width * 0.7
    )
    this.space(22)
    this.ensure(26 + keep)
    this.dot(this.margin + 3.5, this.y - 9.5, section.calendarId, 3.5)
    this.text(name, this.margin + 14, this.y - 13, fonts.semibold, 13, INK)
    if (section.countLabel) {
      const nameWidth = kit.width(fonts.semibold, 13, name)
      const count = this.clean(sanitizeLine(section.countLabel), fonts.regular)
      this.text(
        count,
        this.margin + 14 + nameWidth + 8,
        this.y - 13,
        fonts.regular,
        9,
        FAINT
      )
    }
    this.advance(20)
    this.rule(this.y, HAIR)
    this.advance(8)
  }

  // -- agenda ---------------------------------------------------------------

  agenda() {
    const { doc, fonts } = this
    const hasTime = doc.fields.includes("time")
    const timeWidth = hasTime ? 60 : 0
    const textX = this.margin + timeWidth + 12
    const textWidth = this.margin + this.width - textX

    const layout = (entry: ExportEntry, dated: boolean): Line[] =>
      this.agendaLines(entry, dated, textWidth)

    for (const section of doc.sections) {
      let firstOfSection = true
      const days = section.days
      for (const day of days) {
        const first = day.entries[0]
        const firstLines = first ? layout(first, this.dated(day)) : []
        const keepEntry = this.keepHeight(firstLines)
        if (firstOfSection && section.heading !== null) {
          this.sectionHeading(
            section,
            (this.dayHeaded(day) ? 30 : 0) + keepEntry
          )
        }
        firstOfSection = false
        if (this.dayHeaded(day)) {
          this.dayHeading(
            day,
            section.heading !== null ? 10 : 16,
            keepEntry || 18
          )
        }
        if (day.entries.length === 0) {
          this.ensure(16)
          this.text(
            "Sem eventos",
            this.margin + timeWidth,
            this.y - 12,
            fonts.regular,
            9,
            FAINT
          )
          this.advance(18)
          continue
        }
        day.entries.forEach((entry, index) => {
          const lines =
            entry === first ? firstLines : layout(entry, this.dated(day))
          this.agendaEntry(
            entry,
            lines,
            { hasTime, timeWidth, textX },
            index > 0
          )
        })
      }
    }
  }

  /** How much of an entry must fit under a heading: all of it, or its start. */
  private keepHeight(lines: Line[]) {
    const total = lines.reduce((sum, line) => sum + line.gap + line.lead, 0)
    // Same threshold as `agendaEntry`: an entry that fits a page moves whole,
    // so the heading above it must move with it.
    if (total <= this.pageBody()) return total
    return lines
      .slice(0, 3)
      .reduce((sum, line) => sum + line.gap + line.lead, 0)
  }

  private dayHeading(day: ExportDay, before: number, keep: number) {
    const { fonts, kit } = this
    const heading = kit.fit(
      fonts.semibold,
      11,
      this.clean(sanitizeLine(day.heading ?? ""), fonts.semibold),
      this.width - 50
    )
    this.space(before + 4)
    this.ensure(15 + 6 + keep)
    const baseline = this.y - 11
    this.text(
      heading,
      this.margin,
      baseline,
      fonts.semibold,
      11,
      day.isWeekend ? FAINT : INK
    )
    if (day.isToday) {
      const width = kit.width(fonts.semibold, 11, heading)
      this.pill("Hoje", this.margin + width + 8, baseline)
    }
    this.advance(15 + 6)
  }

  private agendaLines(
    entry: ExportEntry,
    dated: boolean,
    width: number
  ): Line[] {
    const { fonts, kit, doc } = this
    const has = (field: ExportField) => doc.fields.includes(field)
    const groups: Line[][] = []
    if (has("title")) {
      const title =
        this.clean(sanitizeLine(entry.title), fonts.semibold) || "Sem título"
      const wrapped = kit.clamp(
        fonts.semibold,
        10,
        kit.wrap(fonts.semibold, 10, title, width),
        8,
        width
      )
      groups.push(
        wrapped.map((text) => make(text, fonts.semibold, 10, 13, INK))
      )
    }

    const parts: string[] = []
    if (dated) parts.push(entry.dateLabel)
    if (entry.continuation) parts.push(entry.continuation)
    if (has("calendar")) parts.push(entry.calendarName)
    if (has("repeat") && entry.repeat) parts.push(entry.repeat)
    if (has("duration") && entry.duration) parts.push(entry.duration)
    if (has("createdBy") && entry.createdBy) {
      parts.push(`${doc.headers.createdBy} ${entry.createdBy}`)
    }
    const meta = this.clean(
      sanitizeLine(parts.filter((part) => part.trim() !== "").join(" · ")),
      fonts.regular
    )
    if (meta) {
      const wrapped = kit.clamp(
        fonts.regular,
        8.5,
        kit.wrap(fonts.regular, 8.5, meta, width),
        4,
        width
      )
      groups.push(
        wrapped.map((text) => make(text, fonts.regular, 8.5, 11.5, MUTED))
      )
    }

    if (has("description") && entry.description?.trim()) {
      const description = this.clean(
        sanitizeText(entry.description),
        fonts.regular
      )
      const wrapped = kit.wrap(fonts.regular, 9, description, width)
      groups.push(
        wrapped.map((text, index) =>
          make(text, fonts.regular, 9, 12.5, BODY, index === 0 ? 2 : 0)
        )
      )
    }

    if (has("links") && entry.links.length > 0) {
      groups.push(
        entry.links.flatMap((url, index) => {
          const shown = entry.linkTexts[index]?.trim() || url
          // A whole URL wraps; past a few lines it is cut, the link stays whole.
          const wrapped = kit.clamp(
            fonts.regular,
            8.5,
            kit.wrap(
              fonts.regular,
              8.5,
              this.clean(sanitizeLine(shown), fonts.regular),
              width
            ),
            4,
            width
          )
          return wrapped.map((text, part) => {
            const gap = index === 0 && part === 0 ? 2 : 0
            const line = make(text, fonts.regular, 8.5, 12, LINK, gap)
            line.url = url
            return line
          })
        })
      )
    }

    const lines = groups.flat()
    if (!has("title") && lines.length > 0) {
      // Without a title the first thing chosen leads the entry.
      const lead = lines[0]
      if (!lead.url) {
        lines[0] = make(lead.text, fonts.semibold, 10, 13, INK)
      }
    }
    if (lines.length === 0) lines.push(make("", fonts.regular, 10, 13, INK))
    return lines
  }

  private agendaEntry(
    entry: ExportEntry,
    lines: Line[],
    column: { hasTime: boolean; timeWidth: number; textX: number },
    divided: boolean
  ) {
    const { kit } = this
    const timeEnd = column.hasTime && entry.timeShortEnd ? 11 : 0
    const total = lines.reduce((sum, line) => sum + line.gap + line.lead, 0)
    const needed = Math.max(total, (lines[0]?.lead ?? 13) + timeEnd)
    const above = divided ? DIVIDER : 0
    // Whole when it fits on a page; otherwise at least its first lines.
    this.ensure(
      above + (needed <= this.pageBody() ? needed : this.keepHeight(lines))
    )
    // A rule separates it from the event above, never at the top of a page.
    if (divided && !this.atTop) {
      this.advance(DIVIDER_BEFORE)
      this.rule(this.y, SOFT_HAIR)
      this.advance(DIVIDER_AFTER + 0.5)
    }

    lines.forEach((line, index) => {
      this.ensure(line.gap + line.lead)
      this.y -= line.gap
      const baseline = this.baselineIn(this.y, line.lead, line.size)
      if (index === 0) {
        const mainBaseline = this.baselineIn(this.y, 13, 10)
        this.dot(
          this.margin + column.timeWidth + 3,
          mainBaseline + 3.4,
          entry.calendarId
        )
        if (column.hasTime)
          this.agendaTime(entry, mainBaseline, column.timeWidth - 10)
      }
      this.text(
        line.text,
        column.textX,
        baseline,
        line.font,
        line.size,
        line.color
      )
      if (line.url && line.text) {
        const width = kit.width(line.font, line.size, line.text)
        this.link(line.url, column.textX, baseline, width, line.size)
      }
      this.advance(line.lead)
    })
    if (timeEnd && total < 13 + timeEnd) this.advance(13 + timeEnd - total)
    this.advance(7)
  }

  private agendaTime(entry: ExportEntry, baseline: number, width: number) {
    const { fonts, kit } = this
    const draw = (text: string, y: number, grey: boolean) => {
      const numeric = /^[\d:\s–-]+$/.test(text)
      const font = numeric ? fonts.mono : fonts.regular
      const size = numeric ? (grey ? 8 : 9) : 8
      const clean = kit.fit(
        font,
        size,
        this.clean(sanitizeLine(text), font),
        width
      )
      this.text(clean, this.margin, y, font, size, grey ? FAINT : INK)
    }
    const allDay = entry.allDay
    draw(entry.timeShort, baseline, allDay)
    if (entry.timeShortEnd) draw(entry.timeShortEnd, baseline - 11, true)
  }

  // -- table ----------------------------------------------------------------

  table() {
    const { doc } = this
    const needDate = doc.sections.some((section) =>
      section.days.some((day) => this.dated(day))
    )
    const columns = this.tableColumns(needDate)
    const draw = () => this.tableHeaderRow(columns)
    draw()
    this.onNewPage = draw

    // The calendar's dot sits left of the title (or of the calendar name).
    const dotKey = (
      columns.find((c) => c.key === "title") ??
      columns.find((c) => c.key === "calendar")
    )?.key

    for (const section of doc.sections) {
      let firstOfSection = true
      for (const day of section.days) {
        const rows = day.entries.map((entry) =>
          this.tableRow(entry, columns, dotKey)
        )
        // What must fit right under a band: the day's first row, or the start
        // of it when it is taller than a page and will be split.
        const firstRow = rows[0] ? this.rowKeep(rows[0]) : EMPTY_DAY_ROW
        if (firstOfSection && section.heading !== null) {
          // The section band is followed by the day band, then the first row.
          this.tableSectionBand(
            section,
            (this.dayHeaded(day) ? DAY_BAND : 0) + firstRow
          )
        }
        firstOfSection = false
        if (this.dayHeaded(day)) this.tableDayBand(day, firstRow)
        if (day.entries.length === 0) {
          this.ensure(EMPTY_DAY_ROW)
          this.text(
            "Sem eventos",
            this.margin + 6,
            this.baselineIn(this.y, EMPTY_DAY_ROW, 8.5),
            this.fonts.regular,
            8.5,
            FAINT
          )
          this.advance(EMPTY_DAY_ROW)
          this.rule(this.y, SOFT_HAIR)
          continue
        }
        day.entries.forEach((entry, index) => {
          this.drawTableRow(entry, rows[index], columns, dotKey)
        })
      }
    }
    this.onNewPage = null
  }

  private tableColumns(needDate: boolean): TableColumn[] {
    const { doc, fonts, kit } = this
    const specs: TableColumn[] = []
    if (needDate) specs.push({ key: "date", header: "Data", width: 0 })
    for (const field of doc.fields) {
      specs.push({ key: field, header: doc.headers[field], width: 0 })
    }

    // Narrow columns take what their content needs; the rest share the room.
    const sample = doc.sections
      .flatMap((section) => section.days.flatMap((day) => day.entries))
      .filter(
        (_, index, all) =>
          index % Math.max(1, Math.ceil(all.length / 400)) === 0
      )
    const pad = 12
    const fixed: Partial<
      Record<TableColumn["key"], { min: number; max: number }>
    > = {
      date: { min: 62, max: 96 },
      time: { min: 40, max: 84 },
      duration: { min: 44, max: 74 },
    }
    const flex: Partial<Record<TableColumn["key"], number>> = {
      title: 4.5,
      calendar: 1.5,
      description: 5,
      links: 2.2,
      repeat: 1.7,
      createdBy: 1.4,
    }
    for (const column of specs) {
      const range = fixed[column.key]
      const header = kit.width(
        fonts.semibold,
        7.5,
        this.clean(sanitizeLine(column.header), fonts.semibold)
      )
      if (range) {
        const widest = sample.reduce((max, entry) => {
          const [text, font, size] = this.tableFixedText(entry, column.key)
          return Math.max(max, kit.width(font, size, this.clean(text, font)))
        }, header)
        column.width = Math.min(range.max, Math.max(range.min, widest + pad))
      } else {
        column.weight = flex[column.key] ?? 1
        column.min = Math.max(52, header + pad)
        if (column.key === "links") {
          // Room for the longest link text to show whole (within reason).
          const widest = sample.reduce(
            (max, entry) =>
              entry.linkTexts.reduce(
                (inner, label) =>
                  Math.max(
                    inner,
                    kit.width(
                      fonts.regular,
                      8,
                      this.clean(sanitizeLine(label), fonts.regular)
                    )
                  ),
                max
              ),
            0
          )
          column.min = Math.max(column.min, Math.min(96, widest + pad))
        }
      }
    }

    return shareColumnWidths(specs, this.width)
  }

  private tableFixedText(
    entry: ExportEntry,
    key: TableColumn["key"]
  ): [string, PDFFont, number] {
    const { fonts } = this
    if (key === "date") return [entry.dateLabel, fonts.regular, 8.5]
    if (key === "time") {
      return entry.allDay
        ? [entry.timeLabel, fonts.regular, 8.5]
        : [entry.timeLabel, fonts.mono, 8]
    }
    return [entry.duration, fonts.regular, 8.5]
  }

  private tableHeaderRow(columns: TableColumn[]) {
    const { fonts, kit } = this
    const height = TABLE_HEADER - 0.5
    this.ensure(height)
    let x = this.margin
    for (const column of columns) {
      const text = kit.fit(
        fonts.semibold,
        7.5,
        this.clean(sanitizeLine(column.header), fonts.semibold),
        column.width - 12
      )
      this.text(
        text,
        x + 6,
        this.baselineIn(this.y, height, 7.5),
        fonts.semibold,
        7.5,
        MUTED
      )
      x += column.width
    }
    this.advance(height)
    this.rule(this.y, INK, 0.8)
    this.advance(0.5)
  }

  /** `keep` is what must fit under the band (day band and first row). */
  private tableSectionBand(section: ExportSection, keep: number) {
    const { fonts, kit } = this
    this.space(10)
    this.ensure(SECTION_BAND + keep)
    this.page.drawRectangle({
      x: this.margin,
      y: this.y - 22,
      width: this.width,
      height: 22,
      color: BAND_STRONG,
    })
    const baseline = this.baselineIn(this.y, 22, 10)
    this.dot(this.margin + 10, baseline + 3.4, section.calendarId, 3.2)
    const name = kit.fit(
      fonts.semibold,
      10,
      this.clean(sanitizeLine(section.heading ?? ""), fonts.semibold),
      this.width * 0.7
    )
    this.text(name, this.margin + 20, baseline, fonts.semibold, 10, INK)
    if (section.countLabel) {
      const nameWidth = kit.width(fonts.semibold, 10, name)
      this.text(
        this.clean(sanitizeLine(section.countLabel), fonts.regular),
        this.margin + 20 + nameWidth + 8,
        baseline,
        fonts.regular,
        8.5,
        MUTED
      )
    }
    this.advance(22)
  }

  /** `keep` is what must fit under the band (the first row). */
  private tableDayBand(day: ExportDay, keep: number) {
    const { fonts, kit } = this
    this.ensure(DAY_BAND + keep)
    this.page.drawRectangle({
      x: this.margin,
      y: this.y - 18,
      width: this.width,
      height: 18,
      color: BAND,
    })
    const baseline = this.baselineIn(this.y, 18, 9)
    const heading = kit.fit(
      fonts.semibold,
      9,
      this.clean(sanitizeLine(day.heading ?? ""), fonts.semibold),
      this.width - 60
    )
    this.text(
      heading,
      this.margin + 6,
      baseline,
      fonts.semibold,
      9,
      day.isWeekend ? MUTED : INK
    )
    if (day.isToday) {
      this.pill(
        "Hoje",
        this.margin + 6 + kit.width(fonts.semibold, 9, heading) + 8,
        baseline - 1
      )
    }
    this.advance(18)
  }

  /** The most of a row a page can hold under the repeated column header. */
  private rowCapacity() {
    return this.pageBody() - TABLE_HEADER
  }

  /** What must fit under a band: the whole row, or the start of a split one. */
  private rowKeep(row: TableRow) {
    return row.height <= this.rowCapacity() ? row.height : SPLIT_KEEP
  }

  private tableRow(
    entry: ExportEntry,
    columns: TableColumn[],
    dotKey: TableColumn["key"] | undefined
  ): TableRow {
    const { fonts, kit } = this
    const cells: Line[][] = columns.map((column) => {
      const inner = column.width - 12 - (column.key === dotKey ? 9 : 0)
      /** `max` clamps with "…"; without it every line is kept. */
      const plain = (
        text: string,
        font: PDFFont,
        size: number,
        fill: Color,
        max?: number
      ): Line[] => {
        const wrapped = kit.wrap(font, size, this.clean(text, font), inner)
        const lines =
          max === undefined
            ? wrapped
            : kit.clamp(font, size, wrapped, max, inner)
        return lines.map((line) => ({
          text: line,
          font,
          size,
          lead: line === "" ? BLANK_LEAD : ROW_LEAD,
          color: fill,
          gap: 0,
        }))
      }
      switch (column.key) {
        case "date":
          return plain(
            sanitizeLine(entry.dateLabel),
            fonts.regular,
            8.5,
            INK,
            2
          )
        case "time":
          return entry.allDay
            ? plain(sanitizeLine(entry.timeLabel), fonts.regular, 8.5, MUTED, 2)
            : plain(sanitizeLine(entry.timeLabel), fonts.mono, 8, INK, 2)
        case "title": {
          // The calendar's dot sits left of the title.
          const title =
            this.clean(sanitizeLine(entry.title), fonts.semibold) ||
            "Sem título"
          const lines = plain(title, fonts.semibold, 9, INK)
          if (entry.continuation) {
            lines.push(
              ...plain(
                sanitizeLine(entry.continuation),
                fonts.regular,
                8,
                MUTED
              )
            )
          }
          return lines
        }
        case "calendar":
          return plain(
            sanitizeLine(entry.calendarName),
            fonts.regular,
            8.5,
            INK,
            2
          )
        case "description":
          // Typed line breaks stay; nothing is cut.
          return entry.description?.trim()
            ? plain(
                sanitizeText(entry.description).trim(),
                fonts.regular,
                8.5,
                BODY
              )
            : []
        case "links":
          // Wraps in the column (a whole URL up to 3 lines); every line opens it.
          return entry.links.flatMap((url, index): Line[] =>
            plain(
              sanitizeLine(entry.linkTexts[index]?.trim() || url),
              fonts.regular,
              8,
              LINK,
              3
            ).map((line) => Object.assign(line, { url }))
          )
        case "repeat":
          return entry.repeat
            ? plain(sanitizeLine(entry.repeat), fonts.regular, 8.5, INK, 2)
            : []
        case "duration":
          return plain(sanitizeLine(entry.duration), fonts.regular, 8.5, INK, 1)
        default:
          return entry.createdBy
            ? plain(sanitizeLine(entry.createdBy), fonts.regular, 8.5, INK, 2)
            : []
      }
    })
    return { cells, height: cellsHeight(cells) }
  }

  /** A row moves whole to the next page, or, taller than a page, is split. */
  private drawTableRow(
    entry: ExportEntry,
    row: TableRow,
    columns: TableColumn[],
    dotKey: TableColumn["key"] | undefined
  ) {
    if (row.height <= this.rowCapacity()) {
      this.ensure(row.height)
      this.drawRowPart(entry, row.cells, columns, dotKey, true)
      return
    }
    let cells = row.cells
    let first = true
    while (cells.some((cell) => cell.length > 0)) {
      this.ensure(SPLIT_KEEP)
      const room = this.y - BODY_BOTTOM - ROW_PAD * 2
      // Each column keeps as many whole lines as the rest of the page holds.
      const taken = cells.map((cell) => {
        let used = 0
        let count = 0
        for (const line of cell) {
          if (used + line.lead > room) break
          used += line.lead
          count++
        }
        return count
      })
      this.drawRowPart(
        entry,
        cells.map((cell, index) => cell.slice(0, taken[index])),
        columns,
        dotKey,
        first
      )
      cells = cells.map((cell, index) => cell.slice(taken[index]))
      first = false
    }
  }

  /** Draws `cells` from the current position and closes them with the rule. */
  private drawRowPart(
    entry: ExportEntry,
    cells: Line[][],
    columns: TableColumn[],
    dotKey: TableColumn["key"] | undefined,
    firstPart: boolean
  ) {
    const { kit } = this
    let x = this.margin
    columns.forEach((column, index) => {
      const dotted = column.key === dotKey
      const left = x + 6 + (dotted ? 9 : 0)
      let offset = ROW_PAD
      cells[index].forEach((line, lineIndex) => {
        const baseline = this.baselineIn(this.y - offset, line.lead, line.size)
        offset += line.lead
        this.text(line.text, left, baseline, line.font, line.size, line.color)
        if (line.url) {
          this.link(
            line.url,
            left,
            baseline,
            kit.width(line.font, line.size, line.text),
            line.size
          )
        }
        // The dot marks the title's first line, so only the first part has it.
        if (dotted && firstPart && lineIndex === 0) {
          this.dot(x + 6 + 2.7, baseline + 3.2, entry.calendarId, 2.5)
        }
      })
      x += column.width
    })
    this.advance(cellsHeight(cells))
    this.rule(this.y, SOFT_HAIR)
  }
}

/** The height of a row (or part of one): its tallest cell between the pads. */
function cellsHeight(cells: Line[][]) {
  const tallest = Math.max(
    ROW_LEAD,
    ...cells.map((cell) => cell.reduce((sum, line) => sum + line.lead, 0))
  )
  return tallest + ROW_PAD * 2
}

export type TableColumn = {
  key: "date" | ExportField
  header: string
  width: number
  weight?: number
  min?: number
}

/** The narrowest a flexible column gets, however crowded the table. */
export const MIN_FLEX_COLUMN = 30

/**
 * `PDFString.of` writes its value between parentheses as-is. An unescaped `)`
 * would end the string early and let the rest be parsed as PDF syntax (an
 * action injection), so backslashes and parentheses are escaped. The input is
 * a parsed URL, hence pure ASCII with no raw control characters.
 */
function escapePdfString(value: string) {
  return value.replace(/[\\()]/g, "\\$&")
}

/**
 * Sets the widths of the flexible columns (those with a `weight`) from what the
 * fixed ones leave of `total`. Columns under their minimum are raised to it
 * and the rest share what is left by weight; when even the minimums do not fit
 * the minimums shrink to a floor, so the heavy columns (title, description)
 * always stay the widest.
 */
export function shareColumnWidths(
  specs: TableColumn[],
  total: number
): TableColumn[] {
  const fixedSum = specs.reduce((sum, c) => sum + (c.weight ? 0 : c.width), 0)
  const flexColumns = specs.filter((c) => c.weight)
  if (flexColumns.length === 0) {
    const scale = total / (fixedSum || 1)
    for (const c of specs) c.width *= scale
    return specs
  }
  const room = Math.max(total - fixedSum, 0)
  const totalMin = flexColumns.reduce((sum, c) => sum + c.min!, 0)
  // Crowded: lower every minimum to the floor (never above the real one).
  const floors = new Map(
    flexColumns.map((c) => [c, Math.min(c.min!, MIN_FLEX_COLUMN)] as const)
  )
  const floor = (c: TableColumn) => (room <= totalMin ? floors.get(c)! : c.min!)

  let left = room
  let weight = flexColumns.reduce((sum, c) => sum + c.weight!, 0)
  const totalFloor = flexColumns.reduce((sum, c) => sum + floor(c), 0)
  if (room < totalFloor) {
    // Not even the floors fit: share what there is by weight.
    for (const c of flexColumns) c.width = (room * c.weight!) / weight
    return specs
  }
  let pending = [...flexColumns]
  for (let round = 0; round < flexColumns.length; round++) {
    const small = pending.filter((c) => (left * c.weight!) / weight < floor(c))
    if (small.length === 0) break
    for (const c of small) {
      c.width = floor(c)
      left -= floor(c)
      weight -= c.weight!
    }
    pending = pending.filter((c) => !small.includes(c))
  }
  for (const c of pending) c.width = (left * c.weight!) / weight
  return specs
}

type TableRow = { cells: Line[][]; height: number }
