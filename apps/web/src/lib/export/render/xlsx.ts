import ExcelJS from "exceljs"

import type { ExportDocument, ExportEntry } from "../document"
import { bareHex, PRINT } from "./palette"
import { safeHref, sanitizeLine, sanitizeText } from "./text"

/**
 * The spreadsheet: one flat, filter-friendly table (Excel is for sorting,
 * filtering and summing, so there are no merged heading rows to break that).
 * Grouping only decides the order of the rows; a grouping by calendar always
 * gets a "Calendário" column so the group stays visible and filterable.
 *
 * Dates and times are real cells built as UTC from the zone-less wall clock
 * (`startCell`/`endCell`), so Excel shows exactly the clock the user saw.
 */

const DATE_FORMAT = "dd/mm/yyyy"
const MAX_CELL = 32_000
// Excel refuses hyperlinks longer than this (2,079 characters).
const MAX_HYPERLINK = 2079
const MAX_LINK_COLUMNS = 5
// Excel keeps at most 65,530 hyperlinks per sheet; stay clear of it.
export const MAX_SHEET_HYPERLINKS = 60_000
const WEEKDAYS = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
]

const INK = `FF${bareHex(PRINT.ink)}`
const MUTED = `FF${bareHex(PRINT.muted)}`
const LINK = `FF${bareHex(PRINT.link)}`

type Moment = { date: Date; hasTime: boolean }

function parseCell(value: string): Moment | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(value)
  if (!match) return null
  const [, y, m, d, h, min] = match
  const date = new Date(Date.UTC(+y, +m - 1, +d, +(h ?? 0), +(min ?? 0)))
  return Number.isNaN(date.getTime())
    ? null
    : { date, hasTime: h !== undefined }
}

const sameDay = (a: Date, b: Date) =>
  a.getUTCFullYear() === b.getUTCFullYear() &&
  a.getUTCMonth() === b.getUTCMonth() &&
  a.getUTCDate() === b.getUTCDate()

/** Text for a cell: no illegal characters, within Excel's per-cell limit. */
function textCell(value: string, multiline: boolean) {
  const clean = multiline ? sanitizeText(value).trim() : sanitizeLine(value)
  return clean.length > MAX_CELL ? `${clean.slice(0, MAX_CELL - 1)}…` : clean
}

/** A sheet name Excel accepts: at most 31 characters, none of []:*?/\ . */
function sheetName(name: string) {
  const clean = name
    .replace(/[[\]:*?/\\]/g, " ")
    .replace(/^'+|'+$/g, "")
    .trim()
  return clean.slice(0, 31) || "Agenda"
}

type Column = {
  header: string
  /** The cell for one entry (null: empty). */
  value: (entry: ExportEntry) => ExcelJS.CellValue
  style?: Partial<ExcelJS.Style>
  /** A number format that depends on the entry (times, dates). */
  format?: (entry: ExportEntry) => string
  /** How wide the column wants to be, in characters, before the cap. */
  measure: (entry: ExportEntry) => number
  /** Longest line allowed to set the width. */
  cap: number
}

export type XlsxRenderOptions = {
  /** Hyperlinks allowed in the sheet; the rest are written as plain text. */
  maxHyperlinks?: number
}

export async function renderXlsx(
  doc: ExportDocument,
  options: XlsxRenderOptions = {}
): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook()
  workbook.creator = "Agora"
  workbook.title = textCell(doc.title, false)
  workbook.created = new Date()
  workbook.modified = new Date()
  // Title, the period line when there is one, a blank row, then the table.
  const headerRow = doc.periodLabel === null ? 3 : 4
  const sheet = workbook.addWorksheet(sheetName("Agenda"), {
    views: [{ state: "frozen", ySplit: headerRow, showGridLines: true }],
  })

  const entries = doc.sections.flatMap((section) =>
    section.days.flatMap((day) => day.entries)
  )
  const budget = { left: options.maxHyperlinks ?? MAX_SHEET_HYPERLINKS }
  const columns = buildColumns(doc, entries, budget)

  sheet.getCell(1, 1).value = textCell(doc.title, false)
  sheet.getCell(1, 1).font = {
    name: "Calibri",
    size: 14,
    bold: true,
    color: { argb: INK },
  }
  if (doc.periodLabel !== null) {
    sheet.getCell(2, 1).value = textCell(doc.periodLabel, false)
    sheet.getCell(2, 1).font = {
      name: "Calibri",
      size: 11,
      color: { argb: MUTED },
    }
  }

  const header = sheet.getRow(headerRow)
  columns.forEach((column, index) => {
    const cell = header.getCell(index + 1)
    cell.value = textCell(column.header, false)
    cell.font = { name: "Calibri", size: 11, bold: true, color: { argb: INK } }
    cell.border = { bottom: { style: "medium", color: { argb: INK } } }
    cell.alignment = { vertical: "middle" }
  })
  header.height = 22

  if (entries.length === 0) {
    const cell = sheet.getCell(headerRow + 1, 1)
    cell.value = textCell(doc.emptyMessage, false)
    cell.font = { name: "Calibri", size: 11, color: { argb: MUTED } }
  }

  entries.forEach((entry, index) => {
    const row = sheet.getRow(headerRow + 1 + index)
    columns.forEach((column, columnIndex) => {
      const cell = row.getCell(columnIndex + 1)
      cell.value = column.value(entry)
      cell.alignment = { vertical: "top", ...column.style?.alignment }
      const format = column.format?.(entry) ?? column.style?.numFmt
      if (format) cell.numFmt = format
      cell.font = { name: "Calibri", size: 11, ...column.style?.font }
      cell.border = { bottom: { style: "hair", color: { argb: "FFD9D9D9" } } }
    })
  })

  columns.forEach((column, index) => {
    const widest = entries.reduce(
      (max, entry) => Math.max(max, column.measure(entry)),
      column.header.length + 3
    )
    sheet.getColumn(index + 1).width = Math.max(
      9,
      Math.min(column.cap, Math.ceil(widest * 1.08) + 1)
    )
  })

  if (entries.length > 0) {
    sheet.autoFilter = {
      from: { row: headerRow, column: 1 },
      to: { row: headerRow + entries.length, column: columns.length },
    }
  }
  sheet.pageSetup = {
    orientation: "landscape",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    printTitlesRow: `${headerRow}:${headerRow}`,
  }

  const buffer = await workbook.xlsx.writeBuffer()
  return new Uint8Array(buffer)
}

const longest = (text: string) =>
  text.split("\n").reduce((max, line) => Math.max(max, line.length), 0)

function buildColumns(
  doc: ExportDocument,
  entries: ExportEntry[],
  budget: { left: number }
): Column[] {
  const has = (field: ExportDocument["fields"][number]) =>
    doc.fields.includes(field)
  const columns: Column[] = []

  columns.push({
    header: "Data",
    value: (entry) => {
      const moment = parseCell(entry.startCell)
      if (!moment) return null
      // The day alone, so the column sorts and groups by date.
      const { date } = moment
      return new Date(
        Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
      )
    },
    style: { numFmt: DATE_FORMAT, alignment: { horizontal: "left" } },
    measure: () => 10,
    cap: 14,
  })
  columns.push({
    header: "Dia",
    value: (entry) => {
      const moment = parseCell(entry.startCell)
      return moment ? WEEKDAYS[moment.date.getUTCDay()] : null
    },
    measure: () => 13,
    cap: 14,
  })

  for (const field of doc.fields) {
    switch (field) {
      case "time": {
        columns.push({
          header: "Início",
          value: (entry) => parseCell(entry.startCell)?.date ?? null,
          format: (entry) => (entry.allDay ? DATE_FORMAT : "hh:mm"),
          style: { alignment: { horizontal: "left" } },
          measure: () => 16,
          cap: 18,
        })
        columns.push({
          header: "Fim",
          value: (entry) => parseCell(entry.endCell)?.date ?? null,
          format: (entry) => {
            const start = parseCell(entry.startCell)
            const end = parseCell(entry.endCell)
            if (entry.allDay) return DATE_FORMAT
            // A timed event that crosses midnight keeps its end date.
            return start && end && sameDay(start.date, end.date)
              ? "hh:mm"
              : `${DATE_FORMAT} hh:mm`
          },
          style: { alignment: { horizontal: "left" } },
          measure: () => 16,
          cap: 18,
        })
        columns.push({
          header: "Dia inteiro",
          value: (entry) => (entry.allDay ? "Sim" : "Não"),
          measure: () => 11,
          cap: 12,
        })
        break
      }
      case "title":
        columns.push({
          header: doc.headers.title,
          value: (entry) => textCell(entry.title, false),
          style: { alignment: { wrapText: true }, font: { bold: true } },
          measure: (entry) => entry.title.length,
          cap: 50,
        })
        break
      case "calendar":
        columns.push({
          header: doc.headers.calendar,
          value: (entry) => textCell(entry.calendarName, false),
          measure: (entry) => entry.calendarName.length,
          cap: 30,
        })
        break
      case "description":
        columns.push({
          header: doc.headers.description,
          value: (entry) =>
            entry.description?.trim()
              ? textCell(entry.description, true)
              : null,
          style: { alignment: { wrapText: true } },
          measure: (entry) =>
            entry.description ? longest(entry.description) : 0,
          cap: 60,
        })
        break
      case "links": {
        const count = Math.min(
          MAX_LINK_COLUMNS,
          entries.reduce((max, entry) => Math.max(max, entry.links.length), 0)
        )
        // Excel keeps one hyperlink per cell, so each link gets its own column.
        for (let index = 0; index < Math.max(count, 1); index++) {
          const suffix = count > 1 ? ` ${index + 1}` : ""
          columns.push({
            header: `${doc.headers.links}${suffix}`,
            value: (entry) => linkValue(entry, index, budget),
            style: { font: { color: { argb: LINK }, underline: true } },
            measure: (entry) => linkText(entry, index).length,
            cap: 34,
          })
        }
        break
      }
      case "repeat":
        columns.push({
          header: doc.headers.repeat,
          value: (entry) =>
            entry.repeat ? textCell(entry.repeat, false) : null,
          measure: (entry) => entry.repeat?.length ?? 0,
          cap: 34,
        })
        break
      case "duration":
        columns.push({
          header: doc.headers.duration,
          value: (entry) => textCell(entry.duration, false),
          measure: (entry) => entry.duration.length,
          cap: 18,
        })
        break
      case "createdBy":
        columns.push({
          header: doc.headers.createdBy,
          value: (entry) =>
            entry.createdBy ? textCell(entry.createdBy, false) : null,
          measure: (entry) => entry.createdBy?.length ?? 0,
          cap: 30,
        })
        break
    }
  }

  // A file grouped by calendar keeps the group as a column to filter on.
  const grouped = doc.sections.some((section) => section.heading !== null)
  if (grouped && !has("calendar")) {
    columns.push({
      header: doc.headers.calendar,
      value: (entry) => textCell(entry.calendarName, false),
      measure: (entry) => entry.calendarName.length,
      cap: 30,
    })
  }
  return columns
}

function linkText(entry: ExportEntry, index: number) {
  const url = entry.links[index]
  if (!url) return ""
  return textCell(entry.linkLabels[index]?.trim() || url, false)
}

function linkValue(
  entry: ExportEntry,
  index: number,
  budget: { left: number }
): ExcelJS.CellValue {
  const url = entry.links[index]
  if (!url) return null
  const text = linkText(entry, index)
  const href = safeHref(url)
  if (!href || href.length > MAX_HYPERLINK || budget.left <= 0) return text
  budget.left -= 1
  return { text, hyperlink: href, tooltip: href.slice(0, 255) }
}
