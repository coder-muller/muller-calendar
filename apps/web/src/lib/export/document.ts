import type { CalendarColor } from "api/calendar-shared"

import type {
  ExportField,
  ExportFormat,
  ExportLayout,
  ExportOrientation,
} from "./options"

/**
 * The file to write, already decided and worded: `buildExportDocument`
 * (model.ts) makes it from the events and the options, and each renderer
 * (render/*.ts) only lays it out. Plain data (strings, numbers, booleans,
 * arrays), so it crosses into the export worker with `postMessage` as is.
 *
 * Every text is final pt-BR copy in the viewer's time zone; renderers never
 * format a date themselves, except Excel, which also writes the real values
 * (`startCell`/`endCell`) so the sheet can sort and filter them.
 */
export type ExportDocument = {
  format: ExportFormat
  /** PDF and Word; a spreadsheet ignores it. */
  layout: ExportLayout
  /** PDF and Word; a spreadsheet ignores it. */
  orientation: ExportOrientation

  /** The space's name ("Muller"), or "Agenda" when it has none. */
  title: string
  /**
   * "1 a 31 de dezembro de 2026"; null when the period is a single day
   * (nothing to say beyond the day itself).
   */
  periodLabel: string | null
  /**
   * A single-day period: its date leads the file under the title, and PDF and
   * Word show no day heading or date column of their own. Null otherwise.
   */
  dateTitle: ExportDateTitle | null

  /**
   * The chosen fields in EXPORT_FIELDS order, `time` and `title` included
   * only when chosen. Tables use them as columns; the agenda layout reads
   * `time` for its left column and the rest as lines under the title.
   */
  fields: ExportField[]
  /** Column headers of a table, one per field ("Horário", "Título"…). */
  headers: Record<ExportField, string>

  /** Calendars that appear in the file, for legends and colors. */
  calendars: ExportCalendar[]

  /**
   * Grouping "day" and "none": exactly one section with `heading: null`.
   * Grouping "calendar": one section per chosen calendar that has events in
   * the period, in the sidebar's order (empty days are never shown there).
   */
  sections: ExportSection[]

  /** No event in the period: renderers print this line instead. */
  isEmpty: boolean
  /** "Nenhum evento neste período." */
  emptyMessage: string
}

export type ExportDateTitle = {
  /** "Quarta-feira, 9 de dezembro" */
  label: string
  isToday: boolean
}

export type ExportCalendar = {
  id: string
  name: string
  color: CalendarColor
}

export type ExportSection = {
  key: string
  /** The calendar's name, or null when the file is not grouped by calendar. */
  heading: string | null
  /** The calendar's id when grouped by calendar (for its color). */
  calendarId: string | null
  /** "12 eventos" */
  countLabel: string | null
  days: ExportDay[]
}

export type ExportDay = {
  /** "YYYY-MM-DD", or "all" for the single heading-less block of "none". */
  key: string
  /** "Segunda-feira, 7 de dezembro" — null when grouping is "none". */
  heading: string | null
  /** "07/12/2026" for a table's date column when headings are hidden. */
  shortDate: string | null
  /** Today in the viewer's zone (a quiet "Hoje" mark). */
  isToday: boolean
  /** Weekend days (renderers may tint them). */
  isWeekend: boolean
  /** Shown days with nothing on them; true only with includeEmptyDays. */
  entries: ExportEntry[]
}

export type ExportEntry = {
  /** Unique within its day: occurrence id plus, for "each", the day key. */
  key: string
  calendarId: string

  /** The start only: "09:00", "Dia inteiro", "Até 12:00", "A partir de 22:00". */
  timeLabel: string
  /** "09:00" / "Dia inteiro": the agenda's narrow left column. */
  timeShort: string
  /**
   * Second line of the agenda's time column: "até 09/12" for a multi-day
   * event listed once (a date, never an end time), otherwise null.
   */
  timeShortEnd: string | null
  /**
   * The date as a table without day headings shows it: "seg., 07/12/2026",
   * or "07/12 – 09/12/2026" for an event listed once across several days.
   */
  dateLabel: string
  allDay: boolean
  /** "Dia 2 de 3" when a multi-day event is listed on each of its days. */
  continuation: string | null

  title: string
  description: string | null
  /** Absolute http(s) URLs, as stored. */
  links: string[]
  /** "Google Meet", "Zoom"… or the host, aligned with `links` (Excel). */
  linkLabels: string[]
  /**
   * What PDF and Word print for each link, aligned with `links`: the host and
   * the meeting's code ("zoom.us · 812 3456 7890"), or the whole URL.
   */
  linkTexts: string[]
  calendarName: string
  /** "Toda quarta", "Todo mês no dia 3, 10 vezes" — null when not repeating. */
  repeat: string | null
  /** "1 h 30 min", "3 dias" */
  duration: string
  /** null for generated holidays or a removed author. */
  createdBy: string | null

  /**
   * Excel cells: the wall-clock start and end in the viewer's zone written
   * as a zone-less "YYYY-MM-DDTHH:mm" (all-day: "YYYY-MM-DD", end = last
   * day, inclusive). Spreadsheets have no zones, so this is what they show.
   */
  startCell: string
  endCell: string
}
