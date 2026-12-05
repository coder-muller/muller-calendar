import { strFromU8, unzipSync } from "fflate"

import type {
  ExportCalendar,
  ExportDay,
  ExportDocument,
  ExportEntry,
  ExportSection,
} from "../document"
import {
  EXPORT_FIELD_COPY,
  EXPORT_FIELDS,
  type ExportField,
  type ExportFormat,
} from "../options"

/**
 * Hand-built documents for the renderer tests (and for eyeballing samples).
 * Test-only: nothing in the app imports this.
 */

const CALENDARS: ExportCalendar[] = [
  { id: "geral", name: "Geral", color: "blue" },
  { id: "eu", name: "Só eu", color: "lilac" },
  { id: "feriados", name: "Feriados no Brasil", color: "amber" },
]

const WEEKDAYS = [
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
  "Domingo",
]

const pad = (value: number) => String(value).padStart(2, "0")

/** Day `offset` of December 2026 (the 7th is a Monday), "YYYY-MM-DD". */
function dayKey(offset: number) {
  const date = new Date(Date.UTC(2026, 11, 7 + offset))
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
}

function makeEntry(
  index: number,
  overrides: Partial<ExportEntry> = {}
): ExportEntry {
  const hour = 8 + (index % 10)
  const day = dayKey(index % 28)
  const calendar = CALENDARS[index % CALENDARS.length]
  return {
    key: `e${index}`,
    calendarId: calendar.id,
    timeLabel: `${pad(hour)}:00`,
    timeShort: `${pad(hour)}:00`,
    timeShortEnd: null,
    dateLabel: `seg., ${day.slice(8)}/12/2026`,
    allDay: false,
    continuation: null,
    title: `Reunião de alinhamento ${index + 1}`,
    description:
      index % 2 === 0
        ? "Revisar as pendências da semana e combinar os próximos passos.\n\nLevar o relatório impresso."
        : null,
    links: index % 3 === 0 ? ["https://meet.google.com/abc-defg-hij"] : [],
    linkLabels: index % 3 === 0 ? ["Google Meet"] : [],
    linkTexts: index % 3 === 0 ? ["meet.google.com · abc-defg-hij"] : [],
    calendarName: calendar.name,
    repeat: index % 4 === 0 ? "Toda quarta" : null,
    duration: "1 h 30 min",
    createdBy: index % 5 === 0 ? null : "Guilherme Müller",
    startCell: `${day}T${pad(hour)}:00`,
    endCell: `${day}T${pad(hour + 1)}:30`,
    ...overrides,
  }
}

function makeDay(
  offset: number,
  entries: ExportEntry[],
  overrides: Partial<ExportDay> = {}
): ExportDay {
  const weekday = offset % 7
  return {
    key: dayKey(offset),
    heading: `${WEEKDAYS[weekday]}, ${7 + offset} de dezembro`,
    shortDate: `${pad(7 + offset)}/12/2026`,
    isToday: offset === 0,
    isWeekend: weekday >= 5,
    entries,
    ...overrides,
  }
}

const HEADERS: Record<ExportField, string> = {
  time: EXPORT_FIELD_COPY.time.label,
  title: EXPORT_FIELD_COPY.title.label,
  calendar: EXPORT_FIELD_COPY.calendar.label,
  description: EXPORT_FIELD_COPY.description.label,
  links: EXPORT_FIELD_COPY.links.label,
  repeat: EXPORT_FIELD_COPY.repeat.label,
  duration: EXPORT_FIELD_COPY.duration.label,
  createdBy: EXPORT_FIELD_COPY.createdBy.label,
}

export type Shape = {
  format?: ExportFormat
  layout?: ExportDocument["layout"]
  orientation?: ExportDocument["orientation"]
  fields?: readonly ExportField[]
  grouping?: "day" | "calendar" | "none"
  /** How many events to spread over the days. */
  entries?: number
  overrides?: Partial<ExportDocument>
  entry?: (index: number) => Partial<ExportEntry>
}

/** A complete document, built like `buildExportDocument` would. */
export function makeDocument(shape: Shape = {}): ExportDocument {
  const count = shape.entries ?? 6
  const grouping = shape.grouping ?? "day"
  const entries = Array.from({ length: count }, (_, index) =>
    makeEntry(index, shape.entry?.(index))
  )

  let sections: ExportSection[]
  if (grouping === "none") {
    sections = [
      {
        key: "all",
        heading: null,
        calendarId: null,
        countLabel: null,
        days: [
          {
            key: "all",
            heading: null,
            shortDate: null,
            isToday: false,
            isWeekend: false,
            entries,
          },
        ],
      },
    ]
  } else if (grouping === "day") {
    sections = [
      {
        key: "all",
        heading: null,
        calendarId: null,
        countLabel: null,
        days: byDay(entries),
      },
    ]
  } else {
    sections = CALENDARS.map((calendar) => {
      const own = entries.filter((entry) => entry.calendarId === calendar.id)
      return {
        key: calendar.id,
        heading: calendar.name,
        calendarId: calendar.id,
        countLabel: `${own.length} eventos`,
        days: byDay(own),
      }
    }).filter((section) => section.days.length > 0)
  }

  return {
    format: shape.format ?? "pdf",
    layout: shape.layout ?? "agenda",
    orientation: shape.orientation ?? "portrait",
    title: "Muller",
    periodLabel: "7 de dezembro a 3 de janeiro de 2027",
    dateTitle: null,
    fields: [...(shape.fields ?? EXPORT_FIELDS)],
    headers: HEADERS,
    calendars: CALENDARS,
    sections,
    isEmpty: count === 0,
    emptyMessage: "Nenhum evento neste período.",
    ...shape.overrides,
  }
}

function byDay(entries: ExportEntry[]): ExportDay[] {
  const byKey = new Map<string, ExportEntry[]>()
  for (const entry of entries) {
    const key = entry.startCell.slice(0, 10)
    byKey.set(key, [...(byKey.get(key) ?? []), entry])
  }
  return [...byKey.entries()]
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map(([key, list]) => {
      const offset = Math.round(
        (Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8)) -
          Date.UTC(2026, 11, 7)) /
          86_400_000
      )
      return makeDay(((offset % 28) + 28) % 28, list, { key })
    })
}

/** Every part of a zip (docx, xlsx) as text, by path. */
export function unzipText(bytes: Uint8Array): Record<string, string> {
  return Object.fromEntries(
    Object.entries(unzipSync(bytes)).map(([path, data]) => [
      path,
      strFromU8(data),
    ])
  )
}

/** Characters XML 1.0 cannot hold (and Word or Excel would call corrupt). */
/* oxlint-disable no-control-regex */
export const XML_ILLEGAL =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/
/* oxlint-enable no-control-regex */

const URL_2048 = `https://example.com/${"a".repeat(2048 - "https://example.com/".length)}`

/** The documents every renderer must survive, whatever the layout. */
export const CASES: { name: string; shape: Shape }[] = [
  { name: "a normal week", shape: { entries: 12 } },
  { name: "grouped by calendar", shape: { entries: 12, grouping: "calendar" } },
  { name: "not grouped", shape: { entries: 12, grouping: "none" } },
  { name: "empty", shape: { entries: 0 } },
  {
    name: "unicode, emoji, CJK and RTL titles",
    shape: {
      entries: 6,
      entry: (i) => ({
        title: [
          "🎂 Aniversário 中文 Ω",
          "مرحبا بالعالم",
          "שלום עולם",
          "Família 👨‍👩‍👧‍👦 reunida",
          "e\u0301 combinante",
          "Ação — “aspas” … · fim",
        ][i % 6],
      }),
    },
  },
  {
    name: "a 5,000-character description without spaces",
    shape: { entries: 3, entry: () => ({ description: "x".repeat(5000) }) },
  },
  {
    name: "a 200-character title",
    shape: {
      entries: 3,
      entry: () => ({
        title: "Reunião muito longa ".repeat(10).trim().slice(0, 200),
      }),
    },
  },
  {
    name: "a title of 200 characters without spaces",
    shape: { entries: 3, entry: () => ({ title: "W".repeat(200) }) },
  },
  {
    name: "a 2,048-character URL",
    shape: {
      entries: 3,
      entry: () => ({
        links: [URL_2048],
        linkLabels: ["Documento"],
        linkTexts: [URL_2048],
      }),
    },
  },
  {
    name: "several links",
    shape: {
      entries: 3,
      entry: () => ({
        links: [
          "https://zoom.us/j/1",
          "https://meet.google.com/a",
          "https://x.dev/b",
        ],
        linkLabels: ["Zoom", "Google Meet", "x.dev"],
        linkTexts: [
          "https://zoom.us/j/1",
          "https://meet.google.com/a",
          "https://x.dev/b",
        ],
      }),
    },
  },
  {
    name: "control characters",
    shape: {
      entries: 3,
      entry: () => ({
        title: "Com\u0000 controle\u0007\u001F",
        description: "linha 1\r\nlinha 2\u0000\u0007\u001F\rlinha 3\tcom tab",
        calendarName: "Cal\u0001endário",
        createdBy: "Fulano\u0008",
      }),
    },
  },
  {
    name: "titles that look like formulas",
    shape: {
      entries: 4,
      entry: (i) => ({
        title: [
          '=HYPERLINK("http://evil.example","clique")',
          "+55 11 99999-9999",
          "-2+3",
          "@SUM(A1:A9)",
        ][i % 4],
        description: "=1+1",
      }),
    },
  },
  {
    name: "all-day and multi-day events",
    shape: {
      entries: 4,
      entry: (i) => ({
        allDay: true,
        timeLabel: "Dia inteiro",
        timeShort: "Dia inteiro",
        timeShortEnd: null,
        continuation: i % 2 === 0 ? `Dia ${i + 1} de 3` : null,
        startCell: `2026-12-${String(7 + i).padStart(2, "0")}`,
        endCell: `2026-12-${String(9 + i).padStart(2, "0")}`,
      }),
    },
  },
  {
    name: "a description with several typed lines",
    shape: {
      entries: 3,
      entry: () => ({
        description:
          "Interrogatório da ré: Fulana\nTestemunhas de acusação:\n1. Policial A\n2. Policial B",
      }),
    },
  },
  {
    name: "a long title with a long unbroken number",
    shape: {
      entries: 3,
      entry: () => ({ title: "Aud. Una Proc. 12345678901234567890" }),
    },
  },
  {
    name: "a single-day period",
    shape: { entries: 3, overrides: { periodLabel: null } },
  },
  { name: "only the title", shape: { entries: 5, fields: ["title"] } },
  {
    name: "no time",
    shape: { entries: 5, fields: ["title", "calendar", "description"] },
  },
  { name: "only the time", shape: { entries: 5, fields: ["time"] } },
  {
    name: "only the description",
    shape: { entries: 5, fields: ["description"] },
  },
  { name: "only links", shape: { entries: 5, fields: ["links"] } },
  {
    name: "title, repeat, duration and author",
    shape: { entries: 5, fields: ["title", "repeat", "duration", "createdBy"] },
  },
  {
    name: "days with nothing on them",
    shape: {
      entries: 4,
      overrides: {
        sections: [
          {
            key: "all",
            heading: null,
            calendarId: null,
            countLabel: null,
            days: [
              makeDay(0, [makeEntry(0)]),
              makeDay(1, []),
              makeDay(2, [makeEntry(2)]),
            ],
          },
        ],
      },
    },
  },
]
