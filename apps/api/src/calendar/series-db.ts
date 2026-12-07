import {
  and,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  or,
  type SQL,
} from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import {
  snapshotDelta,
  snapshotOf,
  type AuditSnapshotInput,
} from "../audit/record"
import { events } from "../db/schema"
import { ApiError } from "../http/errors"
import { importKeyAfterMove } from "./import-key"
import { MAXIMUM_EVENT_DAYS } from "./shared"
import type { Executor } from "../spaces/db"
import {
  copyHistory,
  diffEvent,
  recordActivity,
  type StoredChange,
} from "./activity"
import {
  isOccurrence,
  MAXIMUM_EXDATES,
  sameRule,
  seriesEndsAt,
  type RecurrenceRule,
} from "./recurrence"
import {
  changedContent,
  hasExdate,
  movedStart,
  occurrenceDuration,
  planScope,
  remainingRule,
  resolveSeriesColumns,
  SERIES_COLUMNS_MESSAGES,
  sameSchedule,
  seriesDto,
  seriesInputOf,
  splitExdates,
  truncatedRule,
  withExdate,
  withoutExdate,
  type Content,
  type SeriesDto,
  type SeriesScope,
} from "./series"

export const eventColumns = {
  id: events.id,
  organizationId: events.organizationId,
  calendarId: events.calendarId,
  title: events.title,
  description: events.description,
  allDay: events.allDay,
  links: events.links,
  startsAt: events.startsAt,
  endsAt: events.endsAt,
  createdBy: events.createdBy,
  recurrence: events.recurrence,
  timeZone: events.timeZone,
  exdates: events.exdates,
  seriesId: events.seriesId,
  originalStart: events.originalStart,
}

export type EventRow = Pick<
  typeof events.$inferSelect,
  keyof typeof eventColumns
>

/** The row of a whole series (its first occurrence plus the rule). */
export type MasterRow = EventRow & { recurrence: RecurrenceRule }

export function isMaster(row: EventRow): row is MasterRow {
  return row.recurrence !== null
}

/** What a body says about an event, once validated. */
type EventValues = {
  title: string
  description: string | null
  allDay: boolean
  links: string[]
  startsAt: Date
  endsAt: Date
}

/**
 * What a write answers with: the edited occurrence (or single event), plus
 * the data the audit entry keeps.
 */
type Edited = {
  row: EventRow
  series: SeriesDto | null
  snapshot?: AuditSnapshotInput | null
}

function joinSnapshotSide(
  into: Record<string, unknown>,
  from?: Record<string, unknown> | null
) {
  for (const [key, value] of Object.entries(from ?? {})) {
    const current = into[key]
    into[key] =
      Array.isArray(current) && Array.isArray(value)
        ? [...current, ...value]
        : value
  }
}

/** Several snapshot parts as one; null when they hold nothing. */
export function mergeSnapshots(
  ...parts: (AuditSnapshotInput | null | undefined)[]
): AuditSnapshotInput | null {
  const before: Record<string, unknown> = {}
  const after: Record<string, unknown> = {}
  // Lists under the same key (the overrides) add up instead of replacing.
  for (const part of parts) {
    joinSnapshotSide(before, part?.before)
    joinSnapshotSide(after, part?.after)
  }
  const hasBefore = Object.keys(before).length > 0
  const hasAfter = Object.keys(after).length > 0
  if (!hasBefore && !hasAfter) return null
  return { before: hasBefore ? before : null, after: hasAfter ? after : null }
}

/** The override rows a series action removed, as the "before" side. */
export function overridesSnapshot(
  rows: readonly EventRow[]
): AuditSnapshotInput | null {
  if (rows.length === 0) return null
  return { before: { overrides: rows.map((row) => snapshotOf(row)) } }
}

/**
 * Rewrites the overrides matching `where` with `changes` (and, for a split,
 * moves them to `moveTo`), answering what the audit keeps: their previous
 * values, which ids changed and which moved. Costs nothing when there is
 * nothing to write.
 */
async function rewriteOverrides(
  tx: Executor,
  where: SQL | undefined,
  changes: Partial<Content>,
  moveTo?: string
): Promise<AuditSnapshotInput | null> {
  const changed = Object.keys(changes).length > 0
  if (!changed && !moveTo) return null
  const found = await tx
    .select({
      id: events.id,
      calendarId: events.calendarId,
      title: events.title,
      description: events.description,
      links: events.links,
    })
    .from(events)
    .where(where)
  if (found.length === 0) return null
  // Only the columns the edit touches go into the snapshot.
  const previous = found.map(({ id, ...row }) =>
    Object.fromEntries([
      ["id", id],
      ...Object.entries(row).filter(([key]) => key in changes),
    ])
  )
  await tx
    .update(events)
    .set({ ...withImportKey(changes), ...(moveTo ? { seriesId: moveTo } : {}) })
    .where(where)
  const ids = previous.map((row) => row.id)
  return {
    before: changed
      ? { overrides: previous.map((row) => snapshotOf(row)) }
      : null,
    after: {
      ...(changed ? { overridesChanged: { ids, ...changes } } : {}),
      ...(moveTo ? { movedOverrides: ids } : {}),
    },
  }
}

/** Fields that tell an occurrence apart from the series it belongs to. */
const OCCURRENCE_IGNORE = [
  "id",
  "seriesId",
  "originalStart",
  "createdBy",
  "recurrence",
  "exdates",
  "timeZone",
]

/** What a series action did, as its history entry and audit entry need it. */
export type AppliedSeriesAction = {
  scope: SeriesScope
  /** Null when the action targeted the whole series. */
  occurrence: { start: Date; allDay: boolean } | null
  /** The data the audit entry keeps. */
  snapshot?: AuditSnapshotInput | null
}

function contentOf(row: {
  calendarId: string
  title: string
  description: string | null
  links: string[]
}): Content {
  return {
    calendarId: row.calendarId,
    title: row.title,
    description: row.description,
    links: row.links,
  }
}

function outOfRange() {
  return new ApiError(
    400,
    "INVALID_TIME",
    "The event leaves the supported dates"
  )
}

function invalidOccurrence(): never {
  throw new ApiError(
    400,
    "INVALID_OCCURRENCE",
    "Not an occurrence of the series"
  )
}

/** The occurrence a scoped request names, which must really exist. */
function requireOccurrence(
  master: MasterRow,
  occurrence: Date | undefined
): Date {
  if (
    !occurrence ||
    Number.isNaN(occurrence.getTime()) ||
    !isOccurrence(seriesInputOf(master), occurrence)
  ) {
    return invalidOccurrence()
  }
  return occurrence
}

export function requireScope(scope: SeriesScope | undefined): SeriesScope {
  if (!scope) {
    throw new ApiError(400, "INVALID_INPUT", "scope is required for a series")
  }
  return scope
}

/** An occurrence as the wire shows it: its override, or the generated one. */
async function presentOccurrence(
  executor: Executor,
  master: MasterRow,
  occurrence: Date
): Promise<Edited & { series: SeriesDto }> {
  const [override] = await executor
    .select(eventColumns)
    .from(events)
    .where(
      and(eq(events.seriesId, master.id), eq(events.originalStart, occurrence))
    )
    .limit(1)
  if (override) {
    return { row: override, series: seriesDto(master, occurrence, true) }
  }
  return {
    row: {
      ...master,
      startsAt: occurrence,
      endsAt: new Date(occurrence.getTime() + occurrenceDuration(master)),
    },
    series: seriesDto(master, occurrence, false),
  }
}

/** A content change that moves rows to another calendar also settles their import key. */
function withImportKey(changes: Partial<Content>) {
  return changes.calendarId === undefined
    ? changes
    : { ...changes, importKey: importKeyAfterMove(changes.calendarId) }
}

function updateMaster(
  executor: Executor,
  id: string,
  set: Partial<Omit<typeof events.$inferInsert, "importKey">> & {
    importKey?: SQL
  }
) {
  return executor
    .update(events)
    .set(set)
    .where(eq(events.id, id))
    .returning(eventColumns)
}

function asMaster(row: EventRow | undefined): MasterRow {
  if (!row || !isMaster(row)) throw new Error("Series was not written")
  return row
}

/** An edit's result plus what it did, for the audit entry. */
export type SeriesEdit = Edited & {
  scope: SeriesScope
  occurrence: { start: Date; allDay: boolean }
  changes: StoredChange[]
  /** A cancelled occurrence came back to life. */
  restored: boolean
}

type EditInput = {
  master: MasterRow
  /** Calendar the event ends up in (already checked for access). */
  calendarId: string
  values: EventValues
  /** Undefined keeps the series' rule; null collapses it to one event. */
  rule: RecurrenceRule | null | undefined
  timeZone: string | undefined
  scope: SeriesScope
  occurrence: Date
}

/**
 * Edits an occurrence, the ones after it, or the whole series, and logs it
 * in the series' history. Run inside the transaction that locked `master`.
 */
export async function editSeries(
  tx: Executor,
  request: Omit<EditInput, "occurrence"> & { occurrence: Date | undefined },
  actorId: string
): Promise<SeriesEdit> {
  const occurrence = requireOccurrence(request.master, request.occurrence)
  const input = { ...request, occurrence }
  const { master } = input
  const isFirst = occurrence.getTime() === master.startsAt.getTime()
  const plan = planScope(input.scope, isFirst)
  // The occurrence as it was shown, before the edit changes it.
  const before = await presentOccurrence(tx, master, occurrence)
  const cancelled = hasExdate(master.exdates, occurrence)

  const edited =
    plan === "this"
      ? await editThis(tx, input)
      : plan === "all"
        ? await editAll(tx, input)
        : await editFollowing(tx, input)

  // The scope actually applied: "following" on the first occurrence is "all".
  const scope: SeriesScope = plan === "split" ? "following" : plan
  const rule = input.rule === undefined ? master.recurrence : input.rule
  const changes = diffEvent(
    { ...before.row, recurrence: master.recurrence },
    { ...edited.row, recurrence: rule }
  )
  const targeted = { start: occurrence, allDay: before.row.allDay }
  // Editing a cancelled occurrence brings it back.
  const restored = cancelled && scope === "this"
  await recordActivity(tx, {
    organizationId: master.organizationId,
    eventId: master.id,
    actorId,
    action: restored ? "restored" : "updated",
    calendars: { from: master.calendarId, to: input.calendarId },
    scope,
    occurrence: targeted,
    changes,
  })
  // A split continues as a new series, which carries the whole history.
  if (plan === "split") {
    await copyHistory(tx, master.id, edited.series?.id ?? edited.row.id)
  }
  // The data the audit entry keeps: an occurrence by its own fields, the
  // others by what happened to the series row (and the overrides it lost).
  const snapshot =
    plan === "this"
      ? mergeSnapshots(
          snapshotDelta(before.row, edited.row, OCCURRENCE_IGNORE),
          cancelled
            ? snapshotDelta(
                { exdates: master.exdates },
                { exdates: withoutExdate(master.exdates, occurrence) }
              )
            : null
        )
      : (edited.snapshot ?? null)
  return {
    ...edited,
    scope,
    occurrence: targeted,
    changes,
    restored,
    snapshot,
  }
}

async function editThis(tx: Executor, input: EditInput): Promise<Edited> {
  const { master, values, occurrence } = input
  if (
    input.calendarId !== master.calendarId ||
    (input.rule !== undefined && !sameRule(input.rule, master.recurrence))
  ) {
    throw new ApiError(
      400,
      "SCOPE_NOT_ALLOWED",
      "Only the series can change its calendar or rule"
    )
  }

  const stored = {
    organizationId: master.organizationId,
    calendarId: master.calendarId,
    createdBy: master.createdBy,
    ...values,
  }
  await tx
    .insert(events)
    .values({
      id: crypto.randomUUID(),
      ...stored,
      seriesId: master.id,
      originalStart: occurrence,
    })
    .onConflictDoUpdate({
      target: [events.seriesId, events.originalStart],
      set: { ...stored, updatedAt: new Date() },
    })

  // Editing a cancelled occurrence brings it back.
  let current = master
  if (hasExdate(master.exdates, occurrence)) {
    current = asMaster(
      (
        await updateMaster(tx, master.id, {
          exdates: withoutExdate(master.exdates, occurrence),
        })
      )[0]
    )
  }
  return presentOccurrence(tx, current, occurrence)
}

/** Keeps the series' zone when its times stay put, so travelling never shifts it. */
function pickZone(input: EditInput, startsAt: Date, endsAt: Date) {
  const { master, values } = input
  const kept =
    values.allDay === master.allDay &&
    startsAt.getTime() === input.occurrence.getTime() &&
    endsAt.getTime() - startsAt.getTime() === occurrenceDuration(master)
  return kept
    ? (master.timeZone ?? input.timeZone)
    : (input.timeZone ?? master.timeZone)
}

async function editAll(tx: Executor, input: EditInput): Promise<Edited> {
  const { master, values, occurrence } = input
  const rule = input.rule === undefined ? master.recurrence : input.rule

  // Master and occurrence share a zone for the "did it move" question.
  const inFrame = movedStart({
    master,
    occurrence,
    next: { ...values, timeZone: master.timeZone },
  })
  if (!inFrame) throw outOfRange()
  const zone = pickZone(input, values.startsAt, values.endsAt)
  const moved =
    zone === master.timeZone
      ? inFrame
      : movedStart({
          master,
          occurrence,
          next: { ...values, timeZone: zone ?? null },
        })
  if (!moved) throw outOfRange()

  const times = { allDay: values.allDay, ...moved }
  const columns = resolveSeriesColumns(times, rule, zone, {
    rule: master.recurrence,
    durationMs: occurrenceDuration(master),
  })
  if (!columns.ok) {
    throw new ApiError(
      400,
      columns.reason,
      SERIES_COLUMNS_MESSAGES[columns.reason]
    )
  }

  const keep =
    rule !== null &&
    sameSchedule(
      { ...master, rule: master.recurrence },
      { ...times, timeZone: columns.timeZone, rule }
    )

  const content: Content = {
    calendarId: input.calendarId,
    title: values.title,
    description: values.description,
    links: values.links,
  }
  const changes = changedContent(contentOf(master), content)
  let removed: EventRow[] = []
  let rewritten: AuditSnapshotInput | null = null
  if (keep) {
    rewritten = await rewriteOverrides(
      tx,
      eq(events.seriesId, master.id),
      changes
    )
  } else {
    removed = await tx
      .delete(events)
      .where(eq(events.seriesId, master.id))
      .returning(eventColumns)
  }

  const [row] = await updateMaster(tx, master.id, {
    ...content,
    ...withImportKey(
      content.calendarId === master.calendarId
        ? {}
        : { calendarId: content.calendarId }
    ),
    allDay: values.allDay,
    ...moved,
    recurrence: columns.recurrence,
    timeZone: columns.timeZone,
    recurrenceEndsAt: columns.recurrenceEndsAt,
    exdates: keep ? master.exdates : [],
  })
  if (!row) throw new ApiError(404, "NOT_FOUND", "Event not found")
  const snapshot = mergeSnapshots(
    snapshotDelta(master, row),
    overridesSnapshot(removed),
    rewritten
  )
  if (!isMaster(row)) return { row, series: null, snapshot }

  // The edited occurrence now starts where the body put it; fall back to the
  // first one when a changed rule no longer includes it.
  const next = isOccurrence(seriesInputOf(row), values.startsAt)
    ? values.startsAt
    : row.startsAt
  return { ...(await presentOccurrence(tx, row, next)), snapshot }
}

async function editFollowing(tx: Executor, input: EditInput): Promise<Edited> {
  const { master, values, occurrence } = input
  const rule = input.rule === undefined ? master.recurrence : input.rule
  const oldSeries = seriesInputOf(master)

  const zone = pickZone(input, values.startsAt, values.endsAt)

  // The rule it continues with: a count only has what is left of it.
  const keepsRule = rule !== null && sameRule(rule, master.recurrence)
  const newRule = keepsRule ? remainingRule(oldSeries, occurrence) : rule
  const newColumns = resolveSeriesColumns(
    values,
    newRule,
    zone,
    // A split that keeps the rule and the duration is as legal as the series.
    keepsRule ? { rule: newRule, durationMs: occurrenceDuration(master) } : null
  )
  if (!newColumns.ok) {
    throw new ApiError(
      400,
      newColumns.reason,
      SERIES_COLUMNS_MESSAGES[newColumns.reason]
    )
  }

  // Exceptions at or after the split follow the new series only when its
  // occurrences are the same instants as before.
  const keep =
    rule !== null &&
    sameSchedule(
      {
        allDay: master.allDay,
        startsAt: occurrence,
        endsAt: new Date(occurrence.getTime() + occurrenceDuration(master)),
        timeZone: master.timeZone,
        rule: master.recurrence,
      },
      { ...values, timeZone: newColumns.timeZone, rule }
    )

  const { before, after } = splitExdates(master.exdates, occurrence)
  const oldRule = truncatedRule(oldSeries, occurrence)
  const [truncated] = await updateMaster(tx, master.id, {
    recurrence: oldRule,
    recurrenceEndsAt: seriesEndsAt({ ...oldSeries, rule: oldRule }),
    exdates: before,
  })

  const content: Content = {
    calendarId: input.calendarId,
    title: values.title,
    description: values.description,
    links: values.links,
  }
  const [created] = await tx
    .insert(events)
    .values({
      id: crypto.randomUUID(),
      organizationId: master.organizationId,
      createdBy: master.createdBy,
      ...content,
      allDay: values.allDay,
      startsAt: values.startsAt,
      endsAt: values.endsAt,
      recurrence: newColumns.recurrence,
      timeZone: newColumns.timeZone,
      recurrenceEndsAt: newColumns.recurrenceEndsAt,
      exdates: keep ? after : [],
    })
    .returning(eventColumns)
  if (!created) throw new Error("Event was not created")

  const later = and(
    eq(events.seriesId, master.id),
    gte(events.originalStart, occurrence)
  )
  let removed: EventRow[] = []
  let rewritten: AuditSnapshotInput | null = null
  if (keep) {
    rewritten = await rewriteOverrides(
      tx,
      later,
      changedContent(contentOf(master), content),
      created.id
    )
  } else {
    removed = await tx.delete(events).where(later).returning(eventColumns)
  }

  const snapshot = mergeSnapshots(
    truncated ? snapshotDelta(master, truncated) : null,
    { after: { newSeries: snapshotOf(created) } },
    overridesSnapshot(removed),
    rewritten
  )
  if (!isMaster(created)) return { row: created, series: null, snapshot }
  return {
    ...(await presentOccurrence(tx, created, created.startsAt)),
    snapshot,
  }
}

type DeleteInput = {
  master: MasterRow
  scope: SeriesScope
  occurrence: Date | undefined
}

/**
 * Deletes an occurrence, the ones after it, or the whole series, and logs it
 * in the series' history.
 */
export async function deleteSeries(
  tx: Executor,
  input: DeleteInput,
  actorId: string
): Promise<AppliedSeriesAction | null> {
  const { master, scope } = input
  const log = async (
    applied: SeriesScope,
    occurrence?: Date,
    snapshot: AuditSnapshotInput | null = null
  ): Promise<AppliedSeriesAction> => {
    const targeted = occurrence
      ? { start: occurrence, allDay: master.allDay }
      : null
    await recordActivity(tx, {
      organizationId: master.organizationId,
      eventId: master.id,
      actorId,
      action: "deleted",
      calendars: { from: master.calendarId, to: master.calendarId },
      scope: applied,
      occurrence: targeted,
    })
    return { scope: applied, occurrence: targeted, snapshot }
  }

  // The whole series: its row and the overrides that go with it.
  const deleteAll = async () => {
    const overrides = await tx
      .delete(events)
      .where(eq(events.seriesId, master.id))
      .returning(eventColumns)
    await tx.delete(events).where(eq(events.id, master.id))
    return log(
      "all",
      undefined,
      mergeSnapshots(
        { before: snapshotOf(master) },
        overridesSnapshot(overrides)
      )
    )
  }

  if (scope === "all") return deleteAll()

  const occurrence = requireOccurrence(master, input.occurrence)
  const isFirst = occurrence.getTime() === master.startsAt.getTime()
  if (planScope(scope, isFirst) === "all") return deleteAll()

  if (scope === "this") {
    const already = hasExdate(master.exdates, occurrence)
    if (!already && master.exdates.length >= MAXIMUM_EXDATES) {
      throw new ApiError(
        409,
        "TOO_MANY_EXCEPTIONS",
        "Too many removed occurrences in this series"
      )
    }
    const removed = await tx
      .delete(events)
      .where(
        and(
          eq(events.seriesId, master.id),
          eq(events.originalStart, occurrence)
        )
      )
      .returning(eventColumns)
    const [updated] = await updateMaster(tx, master.id, {
      exdates: withExdate(master.exdates, occurrence),
    })
    // Deleting what was already gone changed nothing worth a line.
    return already
      ? null
      : log(
          "this",
          occurrence,
          mergeSnapshots(
            updated ? snapshotDelta(master, updated) : null,
            overridesSnapshot(removed)
          )
        )
  }

  const series = seriesInputOf(master)
  const rule = truncatedRule(series, occurrence)
  const [truncated] = await updateMaster(tx, master.id, {
    recurrence: rule,
    recurrenceEndsAt: seriesEndsAt({ ...series, rule }),
    exdates: splitExdates(master.exdates, occurrence).before,
  })
  const removed = await tx
    .delete(events)
    .where(
      and(eq(events.seriesId, master.id), gte(events.originalStart, occurrence))
    )
    .returning(eventColumns)
  return log(
    "following",
    occurrence,
    mergeSnapshots(
      truncated ? snapshotDelta(master, truncated) : null,
      overridesSnapshot(removed)
    )
  )
}

/** Original starts that have an override, per series. */
export async function overrideStarts(executor: Executor, seriesIds: string[]) {
  if (seriesIds.length === 0) return new Map<string, Set<number>>()
  const rows = await executor
    .select({ seriesId: events.seriesId, originalStart: events.originalStart })
    .from(events)
    .where(inArray(events.seriesId, seriesIds))
  return groupStarts(rows)
}

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * The same as `overrideStarts` for the series of a space that may have an
 * occurrence in `range` (the masters' own window filter), restricted to the
 * overrides whose original start can matter there: an occurrence starts less
 * than `MAXIMUM_EVENT_DAYS` before the window and before its end. It needs no
 * list of series, so it can run beside the query that finds them.
 */
export async function overrideStartsInRange(
  executor: Executor,
  organizationId: string,
  range: { startsAt: Date; endsAt: Date }
) {
  const masters = alias(events, "override_masters")
  const rows = await executor
    .select({ seriesId: events.seriesId, originalStart: events.originalStart })
    .from(events)
    .where(
      and(
        inArray(
          events.seriesId,
          executor
            .select({ id: masters.id })
            .from(masters)
            .where(
              and(
                eq(masters.organizationId, organizationId),
                isNotNull(masters.recurrence),
                lt(masters.startsAt, range.endsAt),
                or(
                  isNull(masters.recurrenceEndsAt),
                  gt(masters.recurrenceEndsAt, range.startsAt)
                )
              )
            )
        ),
        gt(
          events.originalStart,
          new Date(range.startsAt.getTime() - MAXIMUM_EVENT_DAYS * DAY_MS)
        ),
        lt(events.originalStart, range.endsAt)
      )
    )
  return groupStarts(rows)
}

function groupStarts(
  rows: { seriesId: string | null; originalStart: Date | null }[]
) {
  const starts = new Map<string, Set<number>>()
  for (const row of rows) {
    if (!row.seriesId || !row.originalStart) continue
    const set = starts.get(row.seriesId) ?? new Set<number>()
    set.add(row.originalStart.getTime())
    starts.set(row.seriesId, set)
  }
  return starts
}
