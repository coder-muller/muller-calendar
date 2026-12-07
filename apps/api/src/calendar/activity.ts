import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  lte,
  notExists,
  sql,
  type SQL,
} from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import { calendars, eventActivity, events, users } from "../db/schema"
import type { Executor } from "../spaces/db"
import type { Viewer } from "./access"
import { visibleTo } from "./queries"
import { sameRule, type RecurrenceRule } from "./recurrence"
import { SERIES_SCOPES, type SeriesScope } from "./series"
import {
  EVENT_ACTIVITY_ACTIONS,
  EVENT_RESTORE_WINDOW_MS,
  type EventActivityAction,
} from "./shared"
import { formatDateOnly, serializeEventTimes } from "./time"

/**
 * An event's history: what is stored (`StoredChange`, with the descriptions
 * and snapshots only the server needs), the pure diff and merge of it, and
 * the wire shape clients get. The writes are called from the transactions of
 * the event routes, so an entry exists exactly when its change does.
 */

/** Entries by the same person on the same target within this merge into one. */
const COALESCE_WINDOW_MS = 5 * 60 * 1000
/** The most entries one history answers with. */
const MAXIMUM_ACTIVITY_ENTRIES = 200

// ---------------------------------------------------------------------------
// Stored shape
// ---------------------------------------------------------------------------

type StoredTimes = { allDay: boolean; startsAt: string; endsAt: string }

export type StoredChange =
  | { field: "title"; from: string; to: string }
  // Kept in full only to tell a net no-op; never sent to clients.
  | { field: "description"; from: string | null; to: string | null }
  | { field: "calendar"; from: string; to: string }
  | { field: "time"; from: StoredTimes; to: StoredTimes }
  | {
      field: "recurrence"
      from: RecurrenceRule | null
      to: RecurrenceRule | null
      // Each side's event start as on the wire: month-by-day, nth-weekday
      // and yearly rules take their day from it.
      fromAnchor: string
      toAnchor: string
    }
  | { field: "links"; from: string[]; to: string[] }

/** A whole event row as JSON, to put it back after a delete. */
export type EventSnapshot = {
  id: string
  organizationId: string
  calendarId: string
  title: string
  description: string | null
  allDay: boolean
  links: string[]
  startsAt: string
  endsAt: string
  createdBy: string | null
  recurrence: RecurrenceRule | null
  timeZone: string | null
  exdates: string[]
  seriesId: string | null
  originalStart: string | null
  createdAt: string
}

/** The calendar the event was in before and after the action. */
type ActivityCalendars = { from: string; to: string }

export type ActivityDetails = {
  changes?: StoredChange[]
  /** Who may see an entry depends on these; see `filterForViewer`. */
  calendars?: ActivityCalendars
  /** Only on the deletion of a whole single event. */
  snapshot?: EventSnapshot
  /** Whether the targeted occurrence is all-day, to format `occurrence`. */
  allDay?: boolean
}

type SnapshotSource = Omit<
  EventSnapshot,
  "startsAt" | "endsAt" | "exdates" | "originalStart" | "createdAt"
> & {
  startsAt: Date
  endsAt: Date
  exdates: Date[]
  originalStart: Date | null
  createdAt: Date
}

export function snapshotOf(row: SnapshotSource): EventSnapshot {
  return {
    ...row,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    exdates: row.exdates.map((date) => date.toISOString()),
    originalStart: row.originalStart?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  }
}

export function rowOfSnapshot(snapshot: EventSnapshot): SnapshotSource {
  return {
    ...snapshot,
    startsAt: new Date(snapshot.startsAt),
    endsAt: new Date(snapshot.endsAt),
    exdates: snapshot.exdates.map((date) => new Date(date)),
    originalStart: snapshot.originalStart
      ? new Date(snapshot.originalStart)
      : null,
    createdAt: new Date(snapshot.createdAt),
  }
}

// ---------------------------------------------------------------------------
// Diff and merge (pure)
// ---------------------------------------------------------------------------

/** What an event is compared by; a series passes its rule explicitly. */
export type Diffable = {
  calendarId: string
  title: string
  description: string | null
  allDay: boolean
  links: string[]
  startsAt: Date
  endsAt: Date
  recurrence: RecurrenceRule | null
}

function sameLinks(a: readonly string[], b: readonly string[]) {
  const set = new Set(a)
  return set.size === new Set(b).size && b.every((link) => set.has(link))
}

function sameTimes(a: StoredTimes, b: StoredTimes) {
  return (
    a.allDay === b.allDay && a.startsAt === b.startsAt && a.endsAt === b.endsAt
  )
}

/** An empty description and none are the same thing. */
function sameDescription(a: string | null, b: string | null) {
  return (a ?? "") === (b ?? "")
}

/** Whether a change leaves things as they were (it nets out to nothing). */
function isNoop(change: StoredChange) {
  switch (change.field) {
    case "title":
    case "calendar":
      return change.from === change.to
    case "description":
      return sameDescription(change.from, change.to)
    case "time":
      return sameTimes(change.from, change.to)
    case "recurrence":
      return sameRule(change.from, change.to)
    default:
      return sameLinks(change.from, change.to)
  }
}

function anchorOf(event: Diffable) {
  return event.allDay
    ? formatDateOnly(event.startsAt)
    : event.startsAt.toISOString()
}

function timesOf(event: Diffable): StoredTimes {
  return {
    allDay: event.allDay,
    startsAt: event.startsAt.toISOString(),
    endsAt: event.endsAt.toISOString(),
  }
}

/** The fields that really changed between two versions of an event. */
export function diffEvent(before: Diffable, after: Diffable): StoredChange[] {
  const candidates: StoredChange[] = [
    { field: "title", from: before.title, to: after.title },
    {
      field: "description",
      from: before.description,
      to: after.description,
    },
    { field: "calendar", from: before.calendarId, to: after.calendarId },
    { field: "time", from: timesOf(before), to: timesOf(after) },
    {
      field: "recurrence",
      from: before.recurrence,
      to: after.recurrence,
      fromAnchor: anchorOf(before),
      toAnchor: anchorOf(after),
    },
    { field: "links", from: before.links, to: after.links },
  ]
  return candidates.filter((change) => !isNoop(change))
}

/** The earliest `from` and the newest `to` of one field. */
function mergeChange(older: StoredChange, newer: StoredChange): StoredChange {
  switch (older.field) {
    case "title":
      return newer.field === "title" ? { ...older, to: newer.to } : older
    case "description":
      return newer.field === "description" ? { ...older, to: newer.to } : older
    case "calendar":
      return newer.field === "calendar" ? { ...older, to: newer.to } : older
    case "time":
      return newer.field === "time" ? { ...older, to: newer.to } : older
    case "recurrence":
      return newer.field === "recurrence"
        ? { ...older, to: newer.to, toAnchor: newer.toAnchor }
        : older
    default:
      return newer.field === "links" ? { ...older, to: newer.to } : older
  }
}

/**
 * Folds a follow-up edit into an earlier entry: per field the earliest `from`
 * and the newest `to`, dropping fields that ended where they began.
 */
export function mergeChanges(
  older: readonly StoredChange[],
  newer: readonly StoredChange[]
): StoredChange[] {
  const merged: StoredChange[] = []
  for (const change of older) {
    const next = newer.find((candidate) => candidate.field === change.field)
    const result = next ? mergeChange(change, next) : change
    if (!isNoop(result)) merged.push(result)
  }
  for (const change of newer) {
    if (!older.some((candidate) => candidate.field === change.field)) {
      merged.push(change)
    }
  }
  return merged
}

// ---------------------------------------------------------------------------
// Wire shape
// ---------------------------------------------------------------------------

type CalendarRef = { id: string; name: string; color: string }
type WireTimes = { allDay: boolean; start: string; end: string }

type WireChange =
  | { field: "title"; from: string; to: string }
  | { field: "description" }
  | { field: "calendar"; from: CalendarRef | null; to: CalendarRef | null }
  | { field: "time"; from: WireTimes; to: WireTimes }
  | {
      field: "recurrence"
      from: RecurrenceRule | null
      to: RecurrenceRule | null
      fromAnchor: string
      toAnchor: string
    }
  | { field: "links"; added: string[]; removed: string[] }

export type WireActivity = {
  id: string
  action: EventActivityAction
  at: string
  actor: { id: string; name: string; image: string | null } | null
  scope: SeriesScope | null
  occurrence: { start: string; allDay: boolean } | null
  changes: WireChange[]
}

function wireTimes(times: StoredTimes): WireTimes {
  return {
    allDay: times.allDay,
    ...serializeEventTimes({
      allDay: times.allDay,
      startsAt: new Date(times.startsAt),
      endsAt: new Date(times.endsAt),
    }),
  }
}

function wireChange(
  change: StoredChange,
  refs: ReadonlyMap<string, CalendarRef>
): WireChange {
  switch (change.field) {
    case "title":
    case "recurrence":
      return change
    case "description":
      // The text itself stays on the server.
      return { field: "description" }
    case "calendar":
      return {
        field: "calendar",
        from: refs.get(change.from) ?? null,
        to: refs.get(change.to) ?? null,
      }
    case "time":
      return {
        field: "time",
        from: wireTimes(change.from),
        to: wireTimes(change.to),
      }
    default:
      return {
        field: "links",
        added: change.to.filter((link) => !change.from.includes(link)),
        removed: change.from.filter((link) => !change.to.includes(link)),
      }
  }
}

/**
 * What a viewer may keep of the entries: an entry made while the event sat
 * in a calendar they cannot see would otherwise show up once it moves into
 * one they can. "created" only says who and when, so it always stays. An
 * entry that ended in a hidden calendar is dropped; one that came out of a
 * hidden calendar keeps only the move, so no earlier value leaks. Entries
 * without calendars (from before they were stored) count as visible.
 */
export function filterForViewer<
  T extends { action: string; details: ActivityDetails },
>(entries: readonly T[], visibleIds: ReadonlySet<string>): T[] {
  const kept: T[] = []
  for (const entry of entries) {
    const moved = entry.details.calendars
    if (entry.action === "created" || !moved) {
      kept.push(entry)
    } else if (!visibleIds.has(moved.to)) {
      continue
    } else if (!visibleIds.has(moved.from)) {
      kept.push({
        ...entry,
        details: {
          ...entry.details,
          changes: [{ field: "calendar", ...moved }],
        },
      })
    } else {
      kept.push(entry)
    }
  }
  return kept
}

function known<T extends string>(
  values: readonly T[],
  value: string | null
): T | null {
  return values.find((candidate) => candidate === value) ?? null
}

type ActivityRow = {
  id: string
  action: string
  scope: string | null
  occurrence: Date | null
  details: ActivityDetails
  updatedAt: Date
  actor: { id: string; name: string; image: string | null } | null
}

function presentActivity(
  row: ActivityRow,
  refs: ReadonlyMap<string, CalendarRef>
): WireActivity | null {
  const action = known(EVENT_ACTIVITY_ACTIONS, row.action)
  if (!action) return null
  const allDay = row.details.allDay ?? false
  return {
    id: row.id,
    action,
    at: row.updatedAt.toISOString(),
    actor: row.actor,
    scope: known(SERIES_SCOPES, row.scope),
    occurrence: row.occurrence
      ? {
          start: allDay
            ? formatDateOnly(row.occurrence)
            : row.occurrence.toISOString(),
          allDay,
        }
      : null,
    changes: (row.details.changes ?? []).map((change) =>
      wireChange(change, refs)
    ),
  }
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

type ActivityInput = {
  organizationId: string
  eventId: string
  actorId: string
  action: EventActivityAction
  scope?: SeriesScope | null
  /** The occurrence a series action targeted. */
  occurrence?: { start: Date; allDay: boolean } | null
  changes?: StoredChange[]
  calendars: ActivityCalendars
  snapshot?: EventSnapshot
}

/** Whether an entry started at `startedAt` still takes a follow-up edit. */
export function withinBurst(startedAt: Date, now: Date) {
  return now.getTime() - startedAt.getTime() <= COALESCE_WINDOW_MS
}

function sameInstant(a: Date | null, b: Date | null) {
  return a === null || b === null ? a === b : a.getTime() === b.getTime()
}

/**
 * Appends an entry. Run it in the transaction of the change it describes.
 * An edit right after the same person's edit of the same target is folded
 * into that entry instead, so a burst of saves reads as one line.
 */
export async function recordActivity(executor: Executor, input: ActivityInput) {
  const now = new Date()
  const scope = input.scope ?? null
  const occurrence = input.occurrence?.start ?? null
  const changes = input.changes ?? []

  if (input.action === "updated") {
    if (changes.length === 0) return
    const [latest] = await executor
      .select({
        id: eventActivity.id,
        action: eventActivity.action,
        actorId: eventActivity.actorId,
        scope: eventActivity.scope,
        occurrence: eventActivity.occurrence,
        details: eventActivity.details,
        createdAt: eventActivity.createdAt,
      })
      .from(eventActivity)
      .where(eq(eventActivity.eventId, input.eventId))
      .orderBy(desc(eventActivity.updatedAt), desc(eventActivity.createdAt))
      .limit(1)
    if (
      latest &&
      latest.action === "updated" &&
      latest.actorId === input.actorId &&
      latest.scope === scope &&
      sameInstant(latest.occurrence, occurrence) &&
      // From the start of the burst, or continuous editing would merge forever.
      withinBurst(latest.createdAt, now)
    ) {
      const merged = mergeChanges(latest.details.changes ?? [], changes)
      if (merged.length === 0) {
        await executor
          .delete(eventActivity)
          .where(eq(eventActivity.id, latest.id))
      } else {
        await executor
          .update(eventActivity)
          .set({
            details: {
              ...latest.details,
              changes: merged,
              calendars: {
                from: latest.details.calendars?.from ?? input.calendars.from,
                to: input.calendars.to,
              },
            },
            updatedAt: now,
          })
          .where(eq(eventActivity.id, latest.id))
      }
      return
    }
  }

  const details: ActivityDetails = { calendars: input.calendars }
  if (changes.length > 0) details.changes = changes
  if (input.snapshot) details.snapshot = input.snapshot
  if (input.occurrence) details.allDay = input.occurrence.allDay
  await executor.insert(eventActivity).values({
    id: crypto.randomUUID(),
    organizationId: input.organizationId,
    eventId: input.eventId,
    actorId: input.actorId,
    action: input.action,
    scope,
    occurrence,
    details,
    createdAt: now,
    updatedAt: now,
  })
}

/**
 * A series split gives the new series its own copy of the history (keeping
 * the timestamps). Snapshots stay behind: they restore the old id only.
 */
export async function copyHistory(
  executor: Executor,
  fromEventId: string,
  toEventId: string
) {
  const rows = await executor
    .select()
    .from(eventActivity)
    .where(eq(eventActivity.eventId, fromEventId))
  if (rows.length === 0) return
  const copies: (typeof eventActivity.$inferInsert)[] = []
  for (const row of rows) {
    const { snapshot: _snapshot, ...details } = row.details
    copies.push({
      id: crypto.randomUUID(),
      organizationId: row.organizationId,
      eventId: toEventId,
      actorId: row.actorId,
      action: row.action,
      scope: row.scope,
      occurrence: row.occurrence,
      details,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    })
  }
  await executor.insert(eventActivity).values(copies)
}

/** Per space, when `purgeOrphans` last swept the whole history. */
const lastFullSweep = new Map<string, number>()
/** How often a space's whole history is re-checked for orphans. */
const FULL_SWEEP_EVERY_MS = 60 * 60 * 1000

/**
 * Drops the history of events that are gone for good: no row any more and
 * nothing deleted within the restore window (which still allows an undo).
 *
 * An event leaves that window only through a "deleted" entry that has aged
 * out of it, so those entries (a small partial index) name every candidate
 * and the cost follows deletions, not the size of the history. Events that
 * vanished without a "deleted" entry (a calendar deleted with its events)
 * are only found by walking the whole history, which happens at most once an
 * hour per space.
 */
export async function purgeOrphans(
  executor: Executor,
  organizationId: string,
  now = Date.now()
) {
  const cutoff = new Date(now - EVENT_RESTORE_WINDOW_MS)
  const gone = (candidates: SQL | undefined) => {
    const recent = alias(eventActivity, "recent")
    return and(
      eq(eventActivity.organizationId, organizationId),
      candidates,
      notExists(
        executor
          .select({ one: sql`1` })
          .from(events)
          .where(eq(events.id, eventActivity.eventId))
      ),
      notExists(
        executor
          .select({ one: sql`1` })
          .from(recent)
          .where(
            and(
              eq(recent.eventId, eventActivity.eventId),
              eq(recent.action, "deleted"),
              gt(recent.createdAt, cutoff)
            )
          )
      )
    )
  }

  const expired = alias(eventActivity, "expired")
  await executor.delete(eventActivity).where(
    gone(
      inArray(
        eventActivity.eventId,
        executor
          .select({ eventId: expired.eventId })
          .from(expired)
          .where(
            and(
              eq(expired.organizationId, organizationId),
              eq(expired.action, "deleted"),
              lte(expired.createdAt, cutoff)
            )
          )
      )
    )
  )

  const last = lastFullSweep.get(organizationId)
  if (last === undefined || now - last >= FULL_SWEEP_EVERY_MS) {
    lastFullSweep.set(organizationId, now)
    await executor.delete(eventActivity).where(gone(undefined))
  }
}

/**
 * The snapshot of the latest deletion of an event, if it is within the
 * restore window and was a single event's. A later deletion without one
 * (a series) must not fall back to an older snapshot.
 */
export async function findRestorable(
  executor: Executor,
  organizationId: string,
  eventId: string
) {
  const cutoff = new Date(Date.now() - EVENT_RESTORE_WINDOW_MS)
  const [entry] = await executor
    .select({ details: eventActivity.details })
    .from(eventActivity)
    .where(
      and(
        eq(eventActivity.organizationId, organizationId),
        eq(eventActivity.eventId, eventId),
        eq(eventActivity.action, "deleted"),
        gt(eventActivity.createdAt, cutoff)
      )
    )
    .orderBy(desc(eventActivity.createdAt))
    .limit(1)
  const snapshot = entry?.details.snapshot
  if (!snapshot) return null
  if (snapshot.createdBy) {
    // The author's account may be gone since; the foreign key would refuse.
    const [author] = await executor
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, snapshot.createdBy))
      .limit(1)
    if (!author) return { ...snapshot, createdBy: null }
  }
  return snapshot
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

/** Calendars a viewer may see among `ids`; the others read as gone. */
async function visibleCalendarRefs(
  executor: Executor,
  organizationId: string,
  viewer: Viewer,
  ids: string[]
) {
  const refs = new Map<string, CalendarRef>()
  if (ids.length === 0) return refs
  const rows = await executor
    .select({ id: calendars.id, name: calendars.name, color: calendars.color })
    .from(calendars)
    .where(and(visibleTo(organizationId, viewer), inArray(calendars.id, ids)))
  for (const row of rows) refs.set(row.id, row)
  return refs
}

const activityColumns = {
  id: eventActivity.id,
  action: eventActivity.action,
  scope: eventActivity.scope,
  occurrence: eventActivity.occurrence,
  details: eventActivity.details,
  updatedAt: eventActivity.updatedAt,
  actorId: users.id,
  actorName: users.name,
  actorImage: users.image,
}

type JoinedActivity = {
  id: string
  action: string
  scope: string | null
  occurrence: Date | null
  details: ActivityDetails
  updatedAt: Date
  actorId: string | null
  actorName: string | null
  actorImage: string | null
}

function toActivityRow(row: JoinedActivity): ActivityRow {
  return {
    id: row.id,
    action: row.action,
    scope: row.scope,
    occurrence: row.occurrence,
    details: row.details,
    updatedAt: row.updatedAt,
    actor:
      row.actorId && row.actorName !== null
        ? { id: row.actorId, name: row.actorName, image: row.actorImage }
        : null,
  }
}

/** Newest first, at most 200 entries, with the event's creation always last. */
export async function listActivity(
  executor: Executor,
  organizationId: string,
  eventId: string,
  viewer: Viewer
): Promise<WireActivity[]> {
  const rows = await executor
    .select(activityColumns)
    .from(eventActivity)
    .leftJoin(users, eq(users.id, eventActivity.actorId))
    .where(
      and(
        eq(eventActivity.organizationId, organizationId),
        eq(eventActivity.eventId, eventId)
      )
    )
    .orderBy(desc(eventActivity.updatedAt), desc(eventActivity.createdAt))
    .limit(MAXIMUM_ACTIVITY_ENTRIES)

  const entries = rows.map(toActivityRow)

  // The creation can fall off the 200 newest, or predate the history.
  let created: WireActivity | null = null
  if (!entries.some((entry) => entry.action === "created")) {
    const [recorded] = await executor
      .select(activityColumns)
      .from(eventActivity)
      .leftJoin(users, eq(users.id, eventActivity.actorId))
      .where(
        and(
          eq(eventActivity.organizationId, organizationId),
          eq(eventActivity.eventId, eventId),
          eq(eventActivity.action, "created")
        )
      )
      .orderBy(asc(eventActivity.createdAt))
      .limit(1)
    if (recorded) {
      entries.push(toActivityRow(recorded))
    } else {
      const [event] = await executor
        .select({
          createdAt: events.createdAt,
          actorId: users.id,
          actorName: users.name,
          actorImage: users.image,
        })
        .from(events)
        .leftJoin(users, eq(users.id, events.createdBy))
        .where(
          and(eq(events.id, eventId), eq(events.organizationId, organizationId))
        )
        .limit(1)
      if (event) {
        created = {
          id: `created:${eventId}`,
          action: "created",
          at: event.createdAt.toISOString(),
          actor:
            event.actorId && event.actorName !== null
              ? {
                  id: event.actorId,
                  name: event.actorName,
                  image: event.actorImage,
                }
              : null,
          scope: null,
          occurrence: null,
          changes: [],
        }
      }
    }
  }

  const calendarIds = new Set<string>()
  for (const entry of entries) {
    const { calendars: moved, changes } = entry.details
    if (moved) {
      calendarIds.add(moved.from)
      calendarIds.add(moved.to)
    }
    for (const change of changes ?? []) {
      if (change.field === "calendar") {
        calendarIds.add(change.from)
        calendarIds.add(change.to)
      }
    }
  }
  const refs = await visibleCalendarRefs(executor, organizationId, viewer, [
    ...calendarIds,
  ])

  const activity = filterForViewer(entries, new Set(refs.keys())).flatMap(
    (entry) => {
      const presented = presentActivity(entry, refs)
      return presented ? [presented] : []
    }
  )
  if (created) activity.push(created)
  return activity
}
