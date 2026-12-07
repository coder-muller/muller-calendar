import type { ImportReport } from "api/calendar-import"
import {
  CALENDAR_COLORS,
  CALENDAR_NAME_MAX,
  type CalendarColor,
} from "api/calendar-shared"

import type { ImportDestinationBody } from "@/components/settings/import/import-request"
import type { Destination, ImportRow } from "@/components/settings/import/types"

export const BASE_CHECK = "base"

/** Which dry run answers for a destination: new and skipped use the plain one. */
export function checkKey(destination: Destination): string {
  return destination.kind === "existing"
    ? `existing:${destination.calendarId}`
    : BASE_CHECK
}

/**
 * The calendar a file most likely belongs to: the writable one holding most
 * of its events, and on a tie the one named like the Google calendar.
 */
export function defaultDestination(
  report: ImportReport,
  writable: ReadonlyArray<{ id: string; name: string }>,
  preferredName: string
): Destination {
  const names = new Map(
    writable.map((calendar) => [calendar.id, calendar.name])
  )
  const candidates = report.existingCalendars.filter((entry) =>
    names.has(entry.calendarId)
  )
  const top = Math.max(0, ...candidates.map((entry) => entry.count))
  const tied = candidates.filter((entry) => entry.count === top)
  const wanted = normalizeName(preferredName)
  const known =
    tied.find(
      (entry) => normalizeName(names.get(entry.calendarId)) === wanted
    ) ?? tied[0]
  return known
    ? { kind: "existing", calendarId: known.calendarId }
    : { kind: "new", visibility: "private" }
}

function normalizeName(name: string | undefined) {
  return (name ?? "").trim().toLocaleLowerCase("pt-BR")
}

/** The least used colour, first in palette order on a tie. */
export function pickColor(
  used: ReadonlyMap<CalendarColor, number>
): CalendarColor {
  let best: CalendarColor = CALENDAR_COLORS[0]
  let bestCount = Number.POSITIVE_INFINITY
  for (const color of CALENDAR_COLORS) {
    const count = used.get(color) ?? 0
    if (count < bestCount) {
      best = color
      bestCount = count
    }
  }
  return best
}

/** Cuts at the limit (in UTF-16 units, as the server counts) without splitting an emoji. */
export function clampName(name: string): string {
  const cut = name.trim().slice(0, CALENDAR_NAME_MAX)
  const last = cut.charCodeAt(cut.length - 1)
  const splitPair =
    last >= 0xd800 && last <= 0xdbff && name.trim().length > cut.length
  return splitPair ? cut.slice(0, -1) : cut
}

export function isValidName(name: string): boolean {
  const length = name.trim().length
  return length >= 1 && length <= CALENDAR_NAME_MAX
}

export type Plan =
  | { state: "checking" }
  | { state: "failed"; message: string }
  | {
      state: "ready"
      /** What a commit would create. */
      create: number
      /** What the destination already holds. */
      already: number
      report: ImportReport
      /** The numbers of an earlier measure, kept while the new one is on its way. */
      stale: boolean
    }

/** What the row would do with its current destination. */
export function planOf(row: ImportRow): Plan {
  const base = row.checks[BASE_CHECK]
  // A file the server could not read has no destination worth measuring.
  if (!base || base.state === "pending") return { state: "checking" }
  if (base.state === "failed") return { state: "failed", message: base.message }

  const check = row.checks[checkKey(row.destination)]
  // A changed destination is being measured: the plain numbers stay on show
  // until the new ones arrive, so nothing on the page jumps in between.
  if (!check || check.state === "pending") {
    return base.state === "ready"
      ? {
          state: "ready",
          create: base.report.created,
          already: base.report.alreadyImported,
          report: base.report,
          stale: true,
        }
      : { state: "checking" }
  }
  if (check.state === "failed")
    return { state: "failed", message: check.message }
  return {
    state: "ready",
    create: check.report.created,
    already: check.report.alreadyImported,
    report: check.report,
    stale: false,
  }
}

/** The name of the Google calendar: the file's own, else its file name. */
export function rowName(row: ImportRow): string {
  const base = row.checks[BASE_CHECK]
  const named = base?.state === "ready" ? base.report.calendarName : null
  return named?.trim() || row.fallbackName
}

/** Whether a commit of this row may start. */
export function isImportable(row: ImportRow): boolean {
  if (row.destination.kind === "skip" || row.ics === null) return false
  // What an earlier round imported is done; it never goes twice.
  if (row.run.state === "done") return false
  if (row.destination.kind === "new" && !isValidName(row.newName)) return false
  const plan = planOf(row)
  return plan.state === "ready" && !plan.stale && plan.create > 0
}

export function destinationBody(row: ImportRow): ImportDestinationBody | null {
  const { destination } = row
  if (destination.kind === "existing") {
    return { kind: "existing", calendarId: destination.calendarId }
  }
  if (destination.kind === "new") {
    return {
      kind: "new",
      name: row.newName.trim(),
      color: row.color,
      visibility: destination.visibility,
    }
  }
  return null
}

export type Totals = {
  /** Events the next import would create. */
  create: number
  already: number
  /** Calendars that take part. */
  calendars: number
  /** Some included row is still being measured. */
  checking: boolean
  /** Some included row cannot go yet (a bad name, a failed check). */
  blocked: boolean
  /** Rows that cannot be imported at all: unreadable, or their check failed. */
  excluded: number
}

export function totalsOf(rows: readonly ImportRow[]): Totals {
  const totals: Totals = {
    create: 0,
    already: 0,
    calendars: 0,
    checking: false,
    blocked: false,
    excluded: 0,
  }
  for (const row of rows) {
    if (row.destination.kind === "skip") continue
    if (row.run.state === "done") continue
    if (row.ics === null) {
      totals.excluded += 1
      continue
    }
    const plan = planOf(row)
    if (plan.state === "failed") totals.excluded += 1
    if (plan.state === "checking" || (plan.state === "ready" && plan.stale)) {
      totals.checking = true
    }
    if (row.destination.kind === "new" && !isValidName(row.newName)) {
      totals.blocked = true
    }
    if (plan.state !== "ready") continue
    totals.already += plan.already
    if (plan.create > 0) {
      totals.create += plan.create
      totals.calendars += 1
    }
  }
  return totals
}

/** What became of one row, for the summary. */
export type Outcome =
  | { kind: "done" }
  | { kind: "importing" }
  | { kind: "failed" }
  /** The file could not be read or measured, so nothing was imported. */
  | { kind: "unreadable"; message: string }
  /** The person chose "Não importar". */
  | { kind: "skipped" }
  | { kind: "nothing-new" }
  /** Left out for another reason (a bad name, never reached). */
  | { kind: "left-out" }

export function outcomeOf(row: ImportRow): Outcome {
  const { run } = row
  if (run.state === "done") return { kind: "done" }
  if (run.state === "importing") return { kind: "importing" }
  if (run.state === "failed") return { kind: "failed" }
  if (row.destination.kind === "skip") return { kind: "skipped" }
  if (row.ics === null) {
    const base = row.checks[BASE_CHECK]
    return {
      kind: "unreadable",
      message: base?.state === "failed" ? base.message : "",
    }
  }
  const plan = planOf(row)
  if (plan.state === "failed") {
    return { kind: "unreadable", message: plan.message }
  }
  if (plan.state === "ready" && !plan.stale && plan.create === 0) {
    return { kind: "nothing-new" }
  }
  return { kind: "left-out" }
}

/**
 * The calendar a "failed" try of a new calendar may already have created
 * (the answer was lost, not the work). Only one that appeared after the
 * row's previous try, is not where another row goes, can take events and is
 * named like the new calendar qualifies; otherwise the retry makes a new one.
 */
export function findCreatedCalendar(input: {
  /** Calendars of the space now. */
  calendars: ReadonlyArray<{ id: string; name: string }>
  /** Ids the space had right before the row's previous try. */
  before: ReadonlySet<string>
  /** Calendars other rows of the batch go to. */
  taken: ReadonlySet<string>
  /** Writable ids among `calendars`. */
  writable: ReadonlySet<string>
  name: string
}): string | null {
  const wanted = normalizeName(input.name)
  const found = input.calendars.find(
    (calendar) =>
      !input.before.has(calendar.id) &&
      !input.taken.has(calendar.id) &&
      input.writable.has(calendar.id) &&
      normalizeName(calendar.name) === wanted
  )
  return found?.id ?? null
}

/** The calendars the other rows of a batch go to (or already went to). */
export function takenCalendars(
  rows: readonly ImportRow[],
  exceptId: string
): Set<string> {
  const taken = new Set<string>()
  for (const row of rows) {
    if (row.id === exceptId) continue
    if (row.destination.kind === "existing") {
      taken.add(row.destination.calendarId)
    }
    if (row.run.state === "done" && row.run.report.calendarId) {
      taken.add(row.run.report.calendarId)
    }
  }
  return taken
}
