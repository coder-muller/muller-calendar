import {
  BorderStyle,
  Document,
  ExternalHyperlink,
  Footer,
  HeadingLevel,
  Packer,
  PageNumber,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TabStopType,
  TextRun,
  UnderlineType,
  VerticalAlign,
  WidthType,
  type ParagraphChild,
} from "docx"

import type {
  ExportCalendar,
  ExportDay,
  ExportDocument,
  ExportEntry,
  ExportSection,
} from "../document"
import type { ExportField } from "../options"
import { bareHex, CALENDAR_SHADES, PRINT } from "./palette"
import { safeHref, sanitizeLine, sanitizeText } from "./text"

/**
 * The Word file. Everything is a real Word construct so it stays editable in
 * Word, Pages and Google Docs: Heading 1/2/3 styles, ordinary paragraphs, real
 * tables (the agenda is a borderless two-column table per day: time | details)
 * and external hyperlinks. Calibri because Funnel Sans is not installed on
 * other people's machines; a missing font would silently become Times.
 */

const FONT = "Calibri"
const MONO = "Consolas"
const INK = bareHex(PRINT.ink)
const BODY = bareHex(PRINT.body)
const MUTED = bareHex(PRINT.muted)
const FAINT = bareHex(PRINT.faint)
const HAIR = bareHex(PRINT.hair)
const BAND = bareHex(PRINT.band)
const BAND_STRONG = bareHex(PRINT.bandStrong)
const LINK = bareHex(PRINT.link)

// A4 in twentieths of a point; docx swaps them itself for landscape.
const PAGE_WIDTH = 11_906
const PAGE_HEIGHT = 16_838
const MARGIN = 1_134
const TIME_COLUMN = 1_150
// The narrowest a flexible table column gets (about 40pt).
const MIN_FLEX_TWIPS = 800

const NO_BORDER = { style: BorderStyle.NONE, size: 0, color: "auto" }
const NO_BORDERS = {
  top: NO_BORDER,
  bottom: NO_BORDER,
  left: NO_BORDER,
  right: NO_BORDER,
}

export async function renderDocx(doc: ExportDocument): Promise<Uint8Array> {
  const landscape = doc.orientation === "landscape"
  const contentWidth = (landscape ? PAGE_HEIGHT : PAGE_WIDTH) - MARGIN * 2
  const calendars = new Map<string, ExportCalendar>(
    doc.calendars.map((calendar) => [calendar.id, calendar])
  )
  const ctx: Context = { doc, calendars, contentWidth }

  const children: (Paragraph | Table)[] = [...header(doc)]
  if (doc.isEmpty) {
    children.push(
      new Paragraph({
        spacing: { before: 120 },
        children: [text(line(doc.emptyMessage), { color: MUTED, size: 21 })],
      })
    )
  } else if (doc.layout === "table") {
    children.push(...tableBody(ctx))
  } else {
    children.push(...agendaBody(ctx))
  }
  // A table cannot end a Word section: it needs a paragraph after it.
  children.push(new Paragraph({ children: [] }))

  const file = new Document({
    creator: "Agora",
    title: line(doc.title) || "Agenda",
    description: doc.periodLabel ? line(doc.periodLabel) : undefined,
    styles: {
      default: {
        document: {
          run: { font: FONT, size: 21, color: INK },
          paragraph: { spacing: { after: 0, line: 264 } },
        },
        heading1: {
          run: { font: FONT, size: 40, bold: true, color: INK },
          paragraph: { spacing: { before: 0, after: 60 } },
        },
        heading2: {
          run: { font: FONT, size: 26, bold: true, color: INK },
          paragraph: { spacing: { before: 360, after: 120 }, keepNext: true },
        },
        heading3: {
          run: { font: FONT, size: 22, bold: true, color: INK },
          paragraph: { spacing: { before: 280, after: 80 }, keepNext: true },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              width: PAGE_WIDTH,
              height: PAGE_HEIGHT,
              orientation: landscape
                ? PageOrientation.LANDSCAPE
                : PageOrientation.PORTRAIT,
            },
            margin: {
              top: MARGIN,
              bottom: MARGIN,
              left: MARGIN,
              right: MARGIN,
              footer: 560,
            },
          },
        },
        footers: { default: footer(contentWidth) },
        children,
      },
    ],
  })
  return new Uint8Array(await Packer.toArrayBuffer(file))
}

type Context = {
  doc: ExportDocument
  calendars: Map<string, ExportCalendar>
  contentWidth: number
}

const line = (value: string) => sanitizeLine(value)

function text(
  value: string,
  options: {
    bold?: boolean
    color?: string
    size?: number
    font?: string
    underline?: boolean
  } = {}
) {
  return new TextRun({
    text: value,
    bold: options.bold,
    color: options.color,
    size: options.size,
    font: options.font,
    underline: options.underline ? { type: UnderlineType.SINGLE } : undefined,
  })
}

function dot(
  calendars: Map<string, ExportCalendar>,
  calendarId: string | null
) {
  const color = calendarId ? calendars.get(calendarId)?.color : undefined
  const shade = CALENDAR_SHADES[color ?? "stone"]
  return text("●", { color: shade.ink.slice(1).toUpperCase(), size: 16 })
}

function header(doc: ExportDocument): Paragraph[] {
  const rule = {
    bottom: { style: BorderStyle.SINGLE, size: 6, space: 8, color: HAIR },
  }
  const below = doc.periodLabel ?? doc.dateTitle
  const title = new Paragraph({
    heading: HeadingLevel.HEADING_1,
    // The rule closes the header block: here when nothing follows the title.
    ...(below ? {} : { spacing: { after: 200 }, border: rule }),
    children: [text(line(doc.title) || "Agenda")],
  })
  if (doc.dateTitle) {
    // One day: its date leads, right under the title, with room below.
    const children: ParagraphChild[] = [
      text(line(doc.dateTitle.label), { bold: true, size: 28 }),
    ]
    if (doc.dateTitle.isToday)
      children.push(text("   Hoje", { color: FAINT, size: 18 }))
    return [
      title,
      new Paragraph({
        spacing: { before: 40, after: 360 },
        border: rule,
        children,
      }),
    ]
  }
  if (!doc.periodLabel) return [title]
  return [
    title,
    new Paragraph({
      spacing: { after: 200 },
      border: rule,
      children: [text(line(doc.periodLabel), { color: MUTED, size: 22 })],
    }),
  ]
}

/** A day's own heading, band or date, unless the file is that one day. */
function dayHeaded(doc: ExportDocument, day: ExportDay) {
  return day.heading !== null && doc.dateTitle === null
}

/** Entries carry their date only when nothing above them says it. */
function datesEntries(doc: ExportDocument, day: ExportDay) {
  return day.heading === null && doc.dateTitle === null
}

function footer(contentWidth: number) {
  return new Footer({
    children: [
      new Paragraph({
        tabStops: [{ type: TabStopType.RIGHT, position: contentWidth }],
        children: [
          new TextRun({
            color: FAINT,
            size: 15,
            children: [
              "\t",
              "Página ",
              PageNumber.CURRENT,
              " de ",
              PageNumber.TOTAL_PAGES,
            ],
          }),
        ],
      }),
    ],
  })
}

/** A description as paragraphs: its own line breaks are kept. */
function descriptionParagraphs(
  value: string,
  size: number,
  color: string
): Paragraph[] {
  const lines = sanitizeText(value).trim().split("\n")
  return lines.map(
    (part, index) =>
      new Paragraph({
        spacing: { before: index === 0 ? 40 : 0, after: 20 },
        children: [text(part.trimEnd(), { color, size })],
      })
  )
}

function linkParagraph(
  entry: ExportEntry,
  index: number,
  size: number,
  first: boolean
): Paragraph {
  const url = entry.links[index]
  const shown = line(entry.linkTexts[index]?.trim() || url)
  const href = safeHref(url)
  const child: ParagraphChild = href
    ? new ExternalHyperlink({
        link: href,
        children: [text(shown, { color: LINK, size, underline: true })],
      })
    : text(shown, { color: MUTED, size })
  return new Paragraph({
    spacing: { before: first ? 40 : 0, after: 20 },
    children: [child],
  })
}

// -- agenda ------------------------------------------------------------------

function agendaBody(ctx: Context): (Paragraph | Table)[] {
  const out: (Paragraph | Table)[] = []
  for (const section of ctx.doc.sections) {
    if (section.heading !== null) out.push(sectionHeading(ctx, section))
    for (const day of section.days) {
      if (dayHeaded(ctx.doc, day)) {
        out.push(dayHeading(day, section.heading !== null))
      }
      if (day.entries.length === 0) {
        out.push(
          new Paragraph({
            children: [text("Sem eventos", { color: FAINT, size: 18 })],
          })
        )
        continue
      }
      out.push(agendaTable(ctx, day))
    }
  }
  return out
}

function sectionHeading(ctx: Context, section: ExportSection) {
  const children: ParagraphChild[] = [
    dot(ctx.calendars, section.calendarId),
    text("  "),
    text(line(section.heading ?? "")),
  ]
  if (section.countLabel) {
    children.push(
      text(`   ${line(section.countLabel)}`, {
        color: FAINT,
        size: 18,
        bold: false,
      })
    )
  }
  return new Paragraph({ heading: HeadingLevel.HEADING_2, children })
}

function dayHeading(day: ExportDay, nested: boolean) {
  const children: ParagraphChild[] = [
    text(line(day.heading ?? ""), day.isWeekend ? { color: MUTED } : {}),
  ]
  if (day.isToday)
    children.push(text("   Hoje", { color: FAINT, size: 17, bold: false }))
  return new Paragraph({
    heading: nested ? HeadingLevel.HEADING_3 : HeadingLevel.HEADING_2,
    children,
  })
}

function agendaTable(ctx: Context, day: ExportDay): Table {
  const hasTime = ctx.doc.fields.includes("time")
  const columnWidths = hasTime
    ? [TIME_COLUMN, ctx.contentWidth - TIME_COLUMN]
    : [ctx.contentWidth]
  return new Table({
    width: { size: ctx.contentWidth, type: WidthType.DXA },
    columnWidths,
    layout: TableLayoutType.FIXED,
    borders: {
      ...NO_BORDERS,
      insideHorizontal: NO_BORDER,
      insideVertical: NO_BORDER,
    },
    rows: day.entries.map((entry, entryIndex) => {
      // A thin light rule separates consecutive entries of the day.
      const borders =
        entryIndex < day.entries.length - 1
          ? {
              ...NO_BORDERS,
              bottom: { style: BorderStyle.SINGLE, size: 4, color: HAIR },
            }
          : NO_BORDERS
      const details = new TableCell({
        width: {
          size: columnWidths[columnWidths.length - 1],
          type: WidthType.DXA,
        },
        borders,
        margins: { top: 240, bottom: 260, left: 0, right: 0 },
        children: agendaDetails(ctx, entry, datesEntries(ctx.doc, day)),
      })
      const cells = hasTime
        ? [
            new TableCell({
              width: { size: TIME_COLUMN, type: WidthType.DXA },
              borders,
              margins: { top: 240, bottom: 260, left: 0, right: 80 },
              children: agendaTime(entry),
            }),
            details,
          ]
        : [details]
      const long = (entry.description?.length ?? 0) > 1_500
      return new TableRow({ cantSplit: !long, children: cells })
    }),
  })
}

function agendaTime(entry: ExportEntry): Paragraph[] {
  const numeric = /^[\d:\s–-]+$/.test(entry.timeShort)
  const out = [
    new Paragraph({
      children: [
        numeric
          ? text(line(entry.timeShort), { font: MONO, size: 19, bold: true })
          : text(line(entry.timeShort), { color: MUTED, size: 17 }),
      ],
    }),
  ]
  if (entry.timeShortEnd) {
    out.push(
      new Paragraph({
        children: [
          text(line(entry.timeShortEnd), {
            font: MONO,
            size: 17,
            color: FAINT,
          }),
        ],
      })
    )
  }
  return out
}

function agendaDetails(
  ctx: Context,
  entry: ExportEntry,
  dated: boolean
): Paragraph[] {
  const { doc } = ctx
  const has = (field: ExportField) => doc.fields.includes(field)
  const groups: { paragraphs: Paragraph[]; lead?: boolean }[] = []

  const parts: string[] = []
  if (dated) parts.push(entry.dateLabel)
  if (entry.continuation) parts.push(entry.continuation)
  if (has("calendar")) parts.push(entry.calendarName)
  if (has("repeat") && entry.repeat) parts.push(entry.repeat)
  if (has("duration") && entry.duration) parts.push(entry.duration)
  if (has("createdBy") && entry.createdBy) {
    parts.push(`${doc.headers.createdBy} ${entry.createdBy}`)
  }
  const meta = line(parts.filter((part) => part.trim() !== "").join(" · "))

  const dotRun = dot(ctx.calendars, entry.calendarId)
  const main = (value: string) =>
    new Paragraph({
      keepNext: true,
      children: [dotRun, text("  "), text(value, { bold: true, size: 21 })],
    })

  if (has("title"))
    groups.push({ paragraphs: [main(line(entry.title) || "Sem título")] })
  const metaParagraph = () =>
    new Paragraph({ children: [text(meta, { color: MUTED, size: 17 })] })
  if (meta) {
    groups.push({
      // Without a title the meta line is what leads the entry.
      paragraphs: has("title") ? [metaParagraph()] : [main(meta)],
    })
  }
  const hasLead = groups.length > 0
  if (has("description") && entry.description?.trim()) {
    groups.push({
      paragraphs: descriptionParagraphs(entry.description, 18, BODY),
    })
  }
  if (has("links") && entry.links.length > 0) {
    groups.push({
      paragraphs: entry.links.map((_, index) =>
        linkParagraph(entry, index, 17, index === 0)
      ),
    })
  }
  const paragraphs = groups.flatMap((group) => group.paragraphs)
  if (!hasLead) {
    // Nothing leads: the dot still marks the entry's calendar.
    paragraphs.unshift(
      new Paragraph({ keepNext: paragraphs.length > 0, children: [dotRun] })
    )
  }
  return paragraphs.length > 0
    ? paragraphs
    : [new Paragraph({ children: [dotRun] })]
}

// -- table -------------------------------------------------------------------

type Column = { key: "date" | ExportField; header: string; width: number }

function tableBody(ctx: Context): (Paragraph | Table)[] {
  const { doc } = ctx
  const needDate = doc.sections.some((section) =>
    section.days.some((day) => datesEntries(doc, day))
  )
  const columns = tableColumns(ctx, needDate)
  const dotKey = (
    columns.find((column) => column.key === "title") ??
    columns.find((column) => column.key === "calendar")
  )?.key
  const span = columns.length

  const band = (children: Paragraph[], fill: string) =>
    new TableRow({
      cantSplit: true,
      children: [
        new TableCell({
          columnSpan: span,
          width: { size: ctx.contentWidth, type: WidthType.DXA },
          shading: { type: ShadingType.CLEAR, color: "auto", fill },
          margins: { top: 70, bottom: 70, left: 100, right: 100 },
          borders: NO_BORDERS,
          verticalAlign: VerticalAlign.CENTER,
          children,
        }),
      ],
    })

  const rows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      cantSplit: true,
      children: columns.map(
        (column) =>
          new TableCell({
            width: { size: column.width, type: WidthType.DXA },
            margins: { top: 70, bottom: 70, left: 100, right: 100 },
            borders: {
              ...NO_BORDERS,
              bottom: { style: BorderStyle.SINGLE, size: 8, color: INK },
            },
            children: [
              new Paragraph({
                children: [
                  text(line(column.header), {
                    bold: true,
                    color: MUTED,
                    size: 16,
                  }),
                ],
              }),
            ],
          })
      ),
    }),
  ]

  for (const section of doc.sections) {
    if (section.heading !== null) {
      const children: ParagraphChild[] = [
        dot(ctx.calendars, section.calendarId),
        text("  "),
        text(line(section.heading), { bold: true, size: 20 }),
      ]
      if (section.countLabel) {
        children.push(
          text(`   ${line(section.countLabel)}`, { color: MUTED, size: 17 })
        )
      }
      rows.push(
        band([new Paragraph({ keepNext: true, children })], BAND_STRONG)
      )
    }
    for (const day of section.days) {
      if (day.heading !== null && dayHeaded(doc, day)) {
        const children: ParagraphChild[] = [
          text(line(day.heading), {
            bold: true,
            size: 18,
            color: day.isWeekend ? MUTED : INK,
          }),
        ]
        if (day.isToday)
          children.push(text("   Hoje", { color: FAINT, size: 16 }))
        rows.push(band([new Paragraph({ keepNext: true, children })], BAND))
      }
      if (day.entries.length === 0) {
        rows.push(
          band(
            [
              new Paragraph({
                children: [text("Sem eventos", { color: FAINT, size: 17 })],
              }),
            ],
            "FFFFFF"
          )
        )
      }
      for (const entry of day.entries) {
        rows.push(
          // Rows may be tall (full descriptions): let them break across pages.
          new TableRow({
            children: columns.map(
              (column) =>
                new TableCell({
                  width: { size: column.width, type: WidthType.DXA },
                  margins: { top: 70, bottom: 70, left: 100, right: 100 },
                  borders: {
                    ...NO_BORDERS,
                    bottom: { style: BorderStyle.SINGLE, size: 4, color: HAIR },
                  },
                  children: tableCell(
                    ctx,
                    entry,
                    column,
                    column.key === dotKey
                  ),
                })
            ),
          })
        )
      }
    }
  }

  return [
    new Table({
      width: { size: ctx.contentWidth, type: WidthType.DXA },
      columnWidths: columns.map((column) => column.width),
      layout: TableLayoutType.FIXED,
      borders: {
        ...NO_BORDERS,
        insideHorizontal: NO_BORDER,
        insideVertical: NO_BORDER,
      },
      rows,
    }),
  ]
}

function tableColumns(ctx: Context, needDate: boolean): Column[] {
  const { doc } = ctx
  const specs: Omit<Column, "width">[] = []
  if (needDate) specs.push({ key: "date", header: "Data" })
  for (const field of doc.fields)
    specs.push({ key: field, header: doc.headers[field] })

  const fixed: Partial<Record<Column["key"], number>> = {
    date: 1_450,
    // "A partir de 08:00" (a multi-day start) still fits on two lines.
    time: 1_200,
    duration: 1_150,
    // Only the site's name ("eproc1g.tjrs.jus.br"), kept on one line.
    links: 1_600,
  }
  const flex: Partial<Record<Column["key"], number>> = {
    title: 4,
    calendar: 1.5,
    description: 5,
    repeat: 1.7,
    createdBy: 1.4,
  }
  const fixedSum = specs.reduce((sum, spec) => sum + (fixed[spec.key] ?? 0), 0)
  const flexSpecs = specs.filter((spec) => fixed[spec.key] === undefined)
  const weightOf = (spec: Omit<Column, "width">) => flex[spec.key] ?? 1
  const room = Math.max(ctx.contentWidth - fixedSum, 0)

  const widths = new Map<Omit<Column, "width">, number>()
  if (flexSpecs.length === 0) {
    // No flexible column: the fixed ones share the whole width.
    for (const spec of specs) {
      widths.set(
        spec,
        Math.floor(
          ((fixed[spec.key] ?? 0) / (fixedSum || 1)) * ctx.contentWidth
        )
      )
    }
  } else {
    for (const spec of specs) {
      if (fixed[spec.key] !== undefined) widths.set(spec, fixed[spec.key]!)
    }
    // Columns under the floor are raised to it (Word would break words
    // mid-word in a narrower one); the rest share what is left by weight.
    const floor = Math.min(MIN_FLEX_TWIPS, Math.floor(room / flexSpecs.length))
    let left = room
    let weight = flexSpecs.reduce((sum, spec) => sum + weightOf(spec), 0)
    let pending = [...flexSpecs]
    for (let round = 0; round < flexSpecs.length; round++) {
      const small = pending.filter(
        (spec) => (left * weightOf(spec)) / weight < floor
      )
      if (small.length === 0) break
      for (const spec of small) {
        widths.set(spec, floor)
        left -= floor
        weight -= weightOf(spec)
      }
      pending = pending.filter((spec) => !small.includes(spec))
    }
    for (const spec of pending) {
      widths.set(spec, Math.floor((left * weightOf(spec)) / weight))
    }
  }
  // Rounding leaves a few twips: give them to the widest column.
  const list = specs.map((spec) => widths.get(spec)!)
  const drift = ctx.contentWidth - list.reduce((sum, width) => sum + width, 0)
  const widest = list.indexOf(Math.max(...list))
  list[widest] = list[widest] + drift
  return specs.map((spec, index) => ({
    key: spec.key,
    header: spec.header,
    width: list[index],
  }))
}

const plain = (
  value: string,
  options: Parameters<typeof text>[1] = { size: 18 }
) => new Paragraph({ children: [text(value, options)] })

function tableCell(
  ctx: Context,
  entry: ExportEntry,
  column: Column,
  dotted: boolean
): Paragraph[] {
  switch (column.key) {
    case "date":
      return [plain(line(entry.dateLabel))]
    case "time":
      return [
        entry.allDay
          ? plain(line(entry.timeLabel), { color: MUTED, size: 18 })
          : plain(line(entry.timeLabel), { font: MONO, size: 17 }),
      ]
    case "title": {
      const children: ParagraphChild[] = []
      if (dotted)
        children.push(dot(ctx.calendars, entry.calendarId), text("  "))
      children.push(
        text(line(entry.title) || "Sem título", { bold: true, size: 18 })
      )
      const out = [new Paragraph({ children })]
      if (entry.continuation) {
        out.push(plain(line(entry.continuation), { color: MUTED, size: 16 }))
      }
      return out
    }
    case "calendar": {
      const children: ParagraphChild[] = []
      if (dotted)
        children.push(dot(ctx.calendars, entry.calendarId), text("  "))
      children.push(text(line(entry.calendarName), { size: 18 }))
      return [new Paragraph({ children })]
    }
    case "description":
      return entry.description?.trim()
        ? descriptionParagraphs(entry.description, 17, BODY)
        : [plain("")]
    case "links":
      return entry.links.length > 0
        ? entry.links.map((_, index) => linkParagraph(entry, index, 16, false))
        : [plain("")]
    case "repeat":
      return [plain(entry.repeat ? line(entry.repeat) : "")]
    case "duration":
      return [plain(line(entry.duration))]
    default:
      return [plain(entry.createdBy ? line(entry.createdBy) : "")]
  }
}
