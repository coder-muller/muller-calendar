import { z } from "zod"

/**
 * What the export panel lets you choose, and the pt-BR copy for it. The panel
 * remembers everything here except the period and the calendars, which start
 * from what the calendar shows each time it opens.
 */

export const EXPORT_FORMATS = ["pdf", "xlsx", "docx"] as const
export type ExportFormat = (typeof EXPORT_FORMATS)[number]

/** PDF and Word only; a spreadsheet is always a table. */
export const EXPORT_LAYOUTS = ["agenda", "table"] as const
export type ExportLayout = (typeof EXPORT_LAYOUTS)[number]

/** PDF and Word only. */
export const EXPORT_ORIENTATIONS = ["portrait", "landscape"] as const
export type ExportOrientation = (typeof EXPORT_ORIENTATIONS)[number]

/**
 * "day": a heading per day. "calendar": a section per calendar, its events
 * under day headings inside it. "none": one chronological list.
 */
export const EXPORT_GROUPINGS = ["day", "calendar", "none"] as const
export type ExportGrouping = (typeof EXPORT_GROUPINGS)[number]

/** An event lasting several days: listed on each of its days, or once. */
export const EXPORT_MULTI_DAY = ["each", "first"] as const
export type ExportMultiDay = (typeof EXPORT_MULTI_DAY)[number]

/** The event data a file can carry, in the order columns and lines use. */
export const EXPORT_FIELDS = [
  "time",
  "title",
  "calendar",
  "description",
  "links",
  "repeat",
  "duration",
  "createdBy",
] as const
export type ExportField = (typeof EXPORT_FIELDS)[number]

export const DEFAULT_EXPORT_FIELDS: readonly ExportField[] = [
  "time",
  "title",
  "calendar",
  "description",
  "links",
]

export const exportPreferencesSchema = z.object({
  format: z.enum(EXPORT_FORMATS),
  layout: z.enum(EXPORT_LAYOUTS),
  orientation: z.enum(EXPORT_ORIENTATIONS),
  grouping: z.enum(EXPORT_GROUPINGS),
  multiDay: z.enum(EXPORT_MULTI_DAY),
  /** Only with grouping "day": days with nothing still get their heading. */
  includeEmptyDays: z.boolean(),
  /** Never empty; kept in EXPORT_FIELDS order. */
  fields: z.array(z.enum(EXPORT_FIELDS)).min(1),
})

/** The choices that survive between openings (localStorage). */
export type ExportPreferences = z.output<typeof exportPreferencesSchema>

export const DEFAULT_EXPORT_PREFERENCES: ExportPreferences = {
  format: "pdf",
  layout: "agenda",
  orientation: "portrait",
  grouping: "day",
  multiDay: "each",
  includeEmptyDays: false,
  fields: [...DEFAULT_EXPORT_FIELDS],
}

/**
 * "view" is what the calendar shows right now (its day, week or month).
 * Every other preset is relative to today. "custom" keeps the typed days.
 */
export const EXPORT_PERIOD_PRESETS = [
  "view",
  "today",
  "tomorrow",
  "this-week",
  "next-week",
  "this-month",
  "next-month",
  "next-7",
  "next-30",
  "next-90",
  "this-year",
  "custom",
] as const
export type ExportPeriodPreset = (typeof EXPORT_PERIOD_PRESETS)[number]

/**
 * Local calendar days, both INCLUSIVE, as "YYYY-MM-DD" (`toDateKey`). At
 * least one day; at most one year: `to` is before `from` plus one year.
 */
export type ExportPeriod = {
  preset: ExportPeriodPreset
  from: string
  to: string
}

/** Everything one export needs besides the events themselves. */
export type ExportOptions = ExportPreferences & {
  period: ExportPeriod
  /** Calendars to include, in the sidebar's order. Never empty. */
  calendarIds: string[]
}

// ---------------------------------------------------------------------------
// pt-BR copy
// ---------------------------------------------------------------------------

export const EXPORT_FORMAT_COPY: Record<
  ExportFormat,
  { label: string; hint: string; extension: string; mime: string }
> = {
  pdf: {
    label: "PDF",
    hint: "Para ler, imprimir ou mandar para alguém",
    extension: "pdf",
    mime: "application/pdf",
  },
  xlsx: {
    label: "Excel",
    hint: "Planilha para filtrar, ordenar e somar",
    extension: "xlsx",
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  },
  docx: {
    label: "Word",
    hint: "Documento para editar no Word, Pages ou Google Docs",
    extension: "docx",
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  },
}

export const EXPORT_LAYOUT_COPY: Record<
  ExportLayout,
  { label: string; hint: string }
> = {
  agenda: {
    label: "Agenda",
    hint: "Horário à esquerda, detalhes embaixo do título",
  },
  table: { label: "Tabela", hint: "Uma linha por evento, uma coluna por dado" },
}

export const EXPORT_ORIENTATION_COPY: Record<
  ExportOrientation,
  { label: string; hint: string }
> = {
  portrait: { label: "Retrato", hint: "Melhor para a agenda" },
  landscape: { label: "Paisagem", hint: "Mais espaço para as colunas" },
}

export const EXPORT_GROUPING_COPY: Record<
  ExportGrouping,
  { label: string; hint: string }
> = {
  day: { label: "Por dia", hint: "Um título para cada dia" },
  calendar: {
    label: "Por calendário",
    hint: "Uma seção por calendário, em ordem de dia",
  },
  none: { label: "Sem agrupar", hint: "Uma lista só, em ordem de data" },
}

export const EXPORT_MULTI_DAY_COPY: Record<
  ExportMultiDay,
  { label: string; hint: string }
> = {
  each: { label: "Em cada dia", hint: "Marcado como “dia 2 de 3”" },
  first: { label: "Só no primeiro dia", hint: "Com a data de fim ao lado" },
}

export const EXPORT_FIELD_COPY: Record<ExportField, { label: string }> = {
  time: { label: "Horário" },
  title: { label: "Título" },
  calendar: { label: "Calendário" },
  description: { label: "Descrição" },
  links: { label: "Links" },
  repeat: { label: "Repetição" },
  duration: { label: "Duração" },
  createdBy: { label: "Criado por" },
}

export const EXPORT_PERIOD_PRESET_COPY: Record<ExportPeriodPreset, string> = {
  view: "O que está na tela",
  today: "Hoje",
  tomorrow: "Amanhã",
  "this-week": "Esta semana",
  "next-week": "Próxima semana",
  "this-month": "Este mês",
  "next-month": "Próximo mês",
  "next-7": "Próximos 7 dias",
  "next-30": "Próximos 30 dias",
  "next-90": "Próximos 90 dias",
  "this-year": "Este ano",
  custom: "Personalizado",
}
