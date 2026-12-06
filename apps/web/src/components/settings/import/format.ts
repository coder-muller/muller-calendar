import {
  IMPORT_SKIP_REASONS,
  type ImportAdjustments,
  type ImportReport,
  type ImportSkipped,
  type ImportSkipReason,
} from "api/calendar-import"

const numberFormat = new Intl.NumberFormat("pt-BR")

export function formatCount(value: number): string {
  return numberFormat.format(value)
}

export function eventsLabel(count: number): string {
  return `${formatCount(count)} ${count === 1 ? "evento" : "eventos"}`
}

const monthFormat = new Intl.DateTimeFormat("pt-BR", {
  month: "short",
  timeZone: "UTC",
})

function monthLabel(day: string): string {
  const [year = 0, month = 1] = day.split("-").map(Number)
  return `${monthFormat.format(new Date(Date.UTC(year, month - 1, 1)))} ${year}`
}

/** "jan. 2019 – dez. 2026", or one month when it is the same. */
export function rangeLabel(range: ImportReport["range"]): string | null {
  if (!range) return null
  const first = monthLabel(range.first)
  const last = monthLabel(range.last)
  return first === last ? first : `${first} – ${last}`
}

const dayFormat = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "medium",
  timeZone: "UTC",
})
const instantFormat = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "medium",
  timeStyle: "short",
})

/** An all-day "YYYY-MM-DD" or an ISO instant, as a readable date. */
export function skippedDate(start: string | null): string {
  if (!start) return "Sem data"
  if (/^\d{4}-\d{2}-\d{2}$/.test(start)) {
    const [year = 0, month = 1, day = 1] = start.split("-").map(Number)
    return dayFormat.format(new Date(Date.UTC(year, month - 1, day)))
  }
  const date = new Date(start)
  return Number.isNaN(date.getTime()) ? "Sem data" : instantFormat.format(date)
}

export const SKIP_REASON_LABEL: Record<ImportSkipReason, string> = {
  unsupported_recurrence: "Repetição não suportada",
  recurrence_mismatch: "Repetição com datas diferentes",
  too_long: "Mais longo que 366 dias",
  invalid_time: "Data ou horário inválido",
  too_many_exdates: "Exceções demais na repetição",
}

export type SkippedItem = ImportSkipped & { calendar?: string }

export type SkippedGroup = {
  reason: ImportSkipReason
  items: SkippedItem[]
}

/** Skipped events grouped by why, in a stable order; empty groups left out. */
export function groupSkipped(items: readonly SkippedItem[]): SkippedGroup[] {
  return IMPORT_SKIP_REASONS.map((reason) => ({
    reason,
    items: items.filter((item) => item.reason === reason),
  })).filter((group) => group.items.length > 0)
}

type Tally = { cancelled: number } & ImportAdjustments

/** Adds up the quiet extras of several files. */
export function sumTallies(
  reports: readonly Pick<ImportReport, "cancelled" | "adjustments">[]
): Tally {
  const total: Tally = {
    cancelled: 0,
    titleTruncated: 0,
    descriptionTruncated: 0,
    linksDropped: 0,
    durationExtended: 0,
  }
  for (const report of reports) {
    total.cancelled += report.cancelled
    total.titleTruncated += report.adjustments.titleTruncated
    total.descriptionTruncated += report.adjustments.descriptionTruncated
    total.linksDropped += report.adjustments.linksDropped
    total.durationExtended += report.adjustments.durationExtended
  }
  return total
}

/** The quiet extras as one line of plain sentences; "" when there are none. */
export function quietNote(tally: Tally): string {
  const parts: string[] = []
  const add = (count: number, one: string, other: string) => {
    if (count > 0) {
      parts.push(`${formatCount(count)} ${count === 1 ? one : other}`)
    }
  }
  add(
    tally.cancelled,
    "evento cancelado ficou de fora",
    "eventos cancelados ficaram de fora"
  )
  add(
    tally.titleTruncated,
    "título longo foi encurtado",
    "títulos longos foram encurtados"
  )
  add(
    tally.descriptionTruncated,
    "descrição longa foi encurtada",
    "descrições longas foram encurtadas"
  )
  add(tally.linksDropped, "link foi removido", "links foram removidos")
  add(
    tally.durationExtended,
    "evento sem duração ganhou a duração mínima",
    "eventos sem duração ganharam a duração mínima"
  )
  return parts.length > 0 ? `${parts.join(". ")}.` : ""
}

/** Strips Google's "_id@group.calendar.google.com" tail from a file name. */
export function nameFromFile(fileName: string): string {
  const base = fileName.replace(/\.ics$/i, "").trim()
  const trimmed = base.replace(/_[^_\s]*@[^\s]*$/, "").trim()
  return trimmed || base
}
