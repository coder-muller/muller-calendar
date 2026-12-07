import { and, eq, inArray, isNull, sql } from "drizzle-orm"

import { calendars, eventActivity, events } from "../../db/schema"
import type { Executor } from "../../spaces/db"
import { canCreateEventIn, type Viewer } from "../access"
import { calendarColumns, visibleTo } from "../queries"
import { resolveSeriesColumns } from "../series"
import { DAY_MS } from "../shared"
import { formatDateOnly } from "../time"
import {
  MAXIMUM_LISTED_SKIPS,
  type ImportEvent,
  type ImportReport,
  type ImportSkipped,
  type ParsedCalendar,
} from "./types"

const KEY_CHUNK = 1000
const INSERT_BATCH = 500

export function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size))
  }
  return out
}

/** The file's dedupe keys, each once, in file order. */
export function fileKeys(parsed: ParsedCalendar): string[] {
  return [...new Set(parsed.events.map((event) => event.key))]
}

/** Which of `keys` the calendar already holds (masters and singles only). */
export async function findImportedKeys(
  executor: Executor,
  calendarId: string,
  keys: readonly string[]
): Promise<Set<string>> {
  const found = new Set<string>()
  for (const part of chunk(keys, KEY_CHUNK)) {
    // oxlint-disable-next-line eslint/no-await-in-loop -- sequential chunks
    const rows = await executor
      .select({ key: events.importKey })
      .from(events)
      .where(
        and(
          eq(events.calendarId, calendarId),
          isNull(events.seriesId),
          inArray(events.importKey, part)
        )
      )
    for (const row of rows) if (row.key) found.add(row.key)
  }
  return found
}

/**
 * Writable calendars of the viewer that already hold events of this file,
 * the fullest first.
 */
export async function findExistingCalendars(
  executor: Executor,
  organizationId: string,
  viewer: Viewer,
  keys: readonly string[]
): Promise<ImportReport["existingCalendars"]> {
  if (keys.length === 0) return []
  const counts = new Map<
    string,
    { count: number; row: Parameters<typeof canCreateEventIn>[0] }
  >()
  for (const part of chunk(keys, KEY_CHUNK)) {
    // oxlint-disable-next-line eslint/no-await-in-loop -- sequential chunks
    const rows = await executor
      .select({ ...calendarColumns, count: sql<number>`count(*)::int` })
      .from(events)
      .innerJoin(calendars, eq(calendars.id, events.calendarId))
      .where(
        and(
          visibleTo(organizationId, viewer),
          isNull(events.seriesId),
          inArray(events.importKey, part)
        )
      )
      .groupBy(calendars.id)
    for (const { count, ...row } of rows) {
      const entry = counts.get(row.id)
      if (entry) entry.count += count
      else counts.set(row.id, { count, row })
    }
  }
  return [...counts.entries()]
    .filter(([, { row }]) => canCreateEventIn(row, viewer))
    .map(([calendarId, { count }]) => ({ calendarId, count }))
    .toSorted(
      (a, b) => b.count - a.count || a.calendarId.localeCompare(b.calendarId)
    )
}

/** Splits the file's events into the new ones and the count already there. */
export function planImport(
  parsed: ParsedCalendar,
  existing: ReadonlySet<string>
) {
  const seen = new Set<string>()
  const fresh: ImportEvent[] = []
  let alreadyImported = 0
  for (const event of parsed.events) {
    // The parser keeps keys unique; a repeat is treated as already there.
    if (existing.has(event.key) || seen.has(event.key)) {
      alreadyImported += 1
      continue
    }
    seen.add(event.key)
    fresh.push(event)
  }
  return { fresh, alreadyImported }
}

function validRange(startsAt: Date, endsAt: Date) {
  return (
    Number.isFinite(startsAt.getTime()) &&
    Number.isFinite(endsAt.getTime()) &&
    endsAt.getTime() > startsAt.getTime()
  )
}

export type Prepared = {
  event: ImportEvent
  columns: ReturnType<typeof resolveSeriesColumns>
}

/**
 * Events the database would reject (bad range, rule without a usable zone)
 * go to the skipped list instead of failing the whole import.
 */
export function prepareEvents(fresh: readonly ImportEvent[]) {
  const ready: Prepared[] = []
  const rejected: ImportSkipped[] = []
  for (const event of fresh) {
    const rangeOk = validRange(event.startsAt, event.endsAt)
    const columns = rangeOk
      ? resolveSeriesColumns(event, event.recurrence, event.timeZone)
      : null
    if (!columns?.ok) {
      rejected.push({
        title: event.title,
        start: !Number.isFinite(event.startsAt.getTime())
          ? null
          : event.allDay
            ? formatDateOnly(event.startsAt)
            : event.startsAt.toISOString(),
        reason: "invalid_time",
      })
      continue
    }
    ready.push({ event, columns })
  }
  return { ready, rejected }
}

/**
 * Inserts masters/singles, then their overrides, plus one "created" history
 * entry per event, in batches. Rows that lose a race on the unique index are
 * not counted. Run inside the transaction.
 */
export async function insertImportedEvents(
  tx: Executor,
  input: {
    organizationId: string
    calendarId: string
    actorId: string
    events: readonly Prepared[]
  }
): Promise<{ created: number }> {
  const { organizationId, calendarId, actorId } = input
  let created = 0

  for (const batch of chunk(input.events, INSERT_BATCH)) {
    const byId = new Map<string, ImportEvent>()
    const values = batch.map(({ event, columns }) => {
      const id = crypto.randomUUID()
      byId.set(id, event)
      return {
        id,
        organizationId,
        calendarId,
        createdBy: actorId,
        title: event.title,
        description: event.description,
        allDay: event.allDay,
        links: event.links,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        recurrence: columns.ok ? columns.recurrence : null,
        timeZone: columns.ok ? columns.timeZone : null,
        recurrenceEndsAt: columns.ok ? columns.recurrenceEndsAt : null,
        exdates: event.exdates,
        importKey: event.key,
      }
    })
    // oxlint-disable-next-line eslint/no-await-in-loop -- ordered batches
    const inserted = await tx
      .insert(events)
      .values(values)
      .onConflictDoNothing()
      .returning({ id: events.id })
    created += inserted.length

    const overrides: (typeof events.$inferInsert)[] = []
    for (const { id } of inserted) {
      const master = byId.get(id)
      if (!master) continue
      const originals = new Set<number>()
      for (const override of master.overrides) {
        const original = override.originalStart.getTime()
        if (
          originals.has(original) ||
          !validRange(override.startsAt, override.endsAt)
        ) {
          continue
        }
        originals.add(original)
        overrides.push({
          id: crypto.randomUUID(),
          organizationId,
          calendarId,
          createdBy: actorId,
          title: override.title,
          description: override.description,
          allDay: override.allDay,
          links: override.links,
          startsAt: override.startsAt,
          endsAt: override.endsAt,
          seriesId: id,
          originalStart: override.originalStart,
          importKey: override.key,
        })
      }
    }
    for (const part of chunk(overrides, INSERT_BATCH)) {
      // oxlint-disable-next-line eslint/no-await-in-loop -- ordered batches
      await tx.insert(events).values(part).onConflictDoNothing()
    }

    if (inserted.length > 0) {
      const now = new Date()
      // Same row `recordActivity` writes for a created event.
      // oxlint-disable-next-line eslint/no-await-in-loop -- ordered batches
      await tx.insert(eventActivity).values(
        inserted.map(({ id }) => ({
          id: crypto.randomUUID(),
          organizationId,
          eventId: id,
          actorId,
          action: "created",
          scope: null,
          occurrence: null,
          details: { calendars: { from: calendarId, to: calendarId } },
          createdAt: now,
          updatedAt: now,
        }))
      )
    }
  }
  return { created }
}

/** "YYYY-MM-DD" of an instant in a zone. */
function localDay(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date)
}

/** First and last day (inclusive) the file's events touch. */
export function eventsRange(
  items: readonly ImportEvent[],
  fallbackTimeZone: string
): ImportReport["range"] {
  let first: string | null = null
  let last: string | null = null
  for (const event of items) {
    if (!validRange(event.startsAt, event.endsAt)) continue
    const zone = event.timeZone ?? fallbackTimeZone
    // Ends are exclusive (all-day: UTC midnight after the last day).
    const start = event.allDay
      ? formatDateOnly(event.startsAt)
      : localDay(event.startsAt, zone)
    const end = event.allDay
      ? formatDateOnly(new Date(event.endsAt.getTime() - DAY_MS))
      : localDay(new Date(event.endsAt.getTime() - 1), zone)
    if (first === null || start < first) first = start
    if (last === null || end > last) last = end
  }
  return first !== null && last !== null ? { first, last } : null
}

export function buildReport(input: {
  parsed: ParsedCalendar
  created: number
  alreadyImported: number
  extraSkipped: readonly ImportSkipped[]
  fallbackTimeZone: string
  existingCalendars: ImportReport["existingCalendars"]
  calendarId: string | null
}): ImportReport {
  const { parsed } = input
  const all = [...parsed.skipped, ...input.extraSkipped]
  return {
    calendarName: parsed.name,
    total: parsed.events.length,
    created: input.created,
    alreadyImported: input.alreadyImported,
    skipped: all.slice(0, MAXIMUM_LISTED_SKIPS),
    skippedCount: all.length,
    cancelled: parsed.cancelled,
    adjustments: parsed.adjustments,
    range: eventsRange(parsed.events, input.fallbackTimeZone),
    existingCalendars: input.existingCalendars,
    calendarId: input.calendarId,
  }
}
