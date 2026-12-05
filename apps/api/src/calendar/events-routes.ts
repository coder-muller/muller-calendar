import { and, asc, eq, gt, isNotNull, isNull, lt, or } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { Hono } from "hono"
import { z } from "zod"

import { getDb } from "../db"
import { calendars, events, users } from "../db/schema"
import { actorOf, auditEventChanges, recordAudit } from "../audit/record"
import type { AuditAction, AuditDetails, AuditRef } from "../audit/shared"
import { ApiError } from "../http/errors"
import { jsonBody, queryParams } from "../http/validate"
import type { SpaceEnv } from "../spaces/context"
import type { Executor } from "../spaces/db"
import { publishFromRequest } from "../realtime/publish"
import {
  canCreateEventIn,
  canDeleteEvent,
  canEditEvent,
  type Viewer,
} from "./access"
import {
  diffEvent,
  findRestorable,
  listActivity,
  purgeOrphans,
  recordActivity,
  rowOfSnapshot,
  snapshotOf,
  type StoredChange,
} from "./activity"
import { brazilHolidaysBetween, isHolidayCategory } from "./holidays"
import { sanitizeLinks } from "./links"
import { expandSeries, recurrenceRuleSchema } from "./recurrence"
import {
  audienceOf,
  calendarColumns,
  findVisibleCalendar,
  loadViewer,
  visibleTo,
} from "./queries"
import {
  EVENT_DESCRIPTION_MAX,
  EVENT_LINK_MAX,
  EVENT_TITLE_MAX,
  MAXIMUM_EVENT_LINKS,
  MAXIMUM_EVENTS_PER_QUERY,
  MAXIMUM_EVENTS_RANGE_DAYS,
} from "./shared"
import {
  deleteSeries,
  editSeries,
  type AppliedSeriesAction,
  eventColumns,
  isMaster,
  overrideStarts,
  requireScope,
  type EventRow,
} from "./series-db"
import {
  occurrenceKey,
  resolveSeriesColumns,
  SERIES_SCOPES,
  seriesDto,
  seriesInputOf,
  type SeriesDto,
} from "./series"
import {
  checkRange,
  formatDateOnly,
  paddedRange,
  resolveEventTimes,
  serializeEventTimes,
  utcDayWindow,
} from "./time"

const DAY_MS = 24 * 60 * 60 * 1000

const rangeQuery = z.object({
  from: z.iso.datetime({ offset: true }),
  to: z.iso.datetime({ offset: true }),
})

const eventBody = z.object({
  calendarId: z.string().min(1).max(100),
  title: z.string().trim().min(1).max(EVENT_TITLE_MAX),
  description: z.string().trim().max(EVENT_DESCRIPTION_MAX).optional(),
  allDay: z.boolean(),
  // Dates or instants; `resolveEventTimes` judges them by `allDay`.
  start: z.string().max(40),
  end: z.string().max(40),
  // Looser than the limit: duplicates are dropped before it applies.
  links: z
    .array(z.string().max(EVENT_LINK_MAX * 2))
    .max(MAXIMUM_EVENT_LINKS * 4)
    .optional(),
})

const createBody = eventBody.extend({
  recurrence: recurrenceRuleSchema.nullish(),
  // IANA zone of a timed series, whose wall clock its occurrences keep.
  timeZone: z.string().max(64).optional(),
})

const updateBody = createBody.extend({
  scope: z.enum(SERIES_SCOPES).optional(),
  // ISO instant: the `series.occurrence` token of the occurrence edited.
  occurrence: z.iso.datetime({ offset: true }).optional(),
})

const deleteQuery = z.object({
  scope: z.enum(SERIES_SCOPES).optional(),
  occurrence: z.iso.datetime({ offset: true }).optional(),
})

type EventBody = z.output<typeof eventBody>

function toDto(
  row: Pick<
    EventRow,
    | "id"
    | "calendarId"
    | "title"
    | "description"
    | "allDay"
    | "links"
    | "startsAt"
    | "endsAt"
    | "createdBy"
  >,
  author: { id: string; name: string } | null,
  calendar: Parameters<typeof canEditEvent>[0],
  viewer: Viewer,
  series: SeriesDto | null
) {
  return {
    // Occurrences share their series' row, so their key carries the instant.
    id: series ? occurrenceKey(series.id, new Date(series.occurrence)) : row.id,
    eventId: series ? series.id : row.id,
    calendarId: row.calendarId,
    title: row.title,
    description: row.description,
    allDay: row.allDay,
    links: row.links,
    ...serializeEventTimes(row),
    createdBy: author,
    canEdit: canEditEvent(calendar, row, viewer),
    canDelete: canDeleteEvent(calendar, row, viewer),
    series,
  }
}

/** Validates the body's times and links into what is stored. */
function resolveBody(body: EventBody) {
  const times = resolveEventTimes(body)
  if (!times.ok) {
    throw new ApiError(400, times.reason, "Invalid event time")
  }
  const links = sanitizeLinks(body.links ?? [])
  if (!links.ok) {
    throw new ApiError(400, links.reason, "Invalid event links")
  }
  return {
    title: body.title,
    description: body.description ? body.description : null,
    allDay: body.allDay,
    links: links.links,
    startsAt: times.startsAt,
    endsAt: times.endsAt,
  }
}

/** Nothing is ever stored in, or moved into, the generated holidays calendar. */
function assertWritable(calendar: { kind: string }) {
  if (calendar.kind === "holidays") {
    throw new ApiError(
      400,
      "CALENDAR_READ_ONLY",
      "This calendar cannot hold events"
    )
  }
}

/** Seeing a calendar is not enough to put events in it. */
function assertCanCreateIn(
  calendar: Parameters<typeof canCreateEventIn>[0],
  viewer: Viewer
) {
  if (!canCreateEventIn(calendar, viewer)) {
    throw new ApiError(403, "FORBIDDEN", "You are not allowed to do this")
  }
}

/**
 * The holidays of the space's holidays calendar (if it has one) overlapping
 * the window, shaped like stored events: all-day, UTC midnight to the next.
 */
async function holidayEvents(
  organizationId: string,
  viewer: Viewer,
  window: { startsAt: Date; endsAt: Date }
) {
  const [calendar] = await getDb()
    .select({
      id: calendars.id,
      holidayCategories: calendars.holidayCategories,
    })
    .from(calendars)
    .where(
      and(
        // Hidden from this viewer's roles: no holidays at all for them.
        visibleTo(organizationId, viewer),
        eq(calendars.kind, "holidays")
      )
    )
    .limit(1)
  if (!calendar?.holidayCategories) return []

  const { firstDay, endDay } = utcDayWindow(window)
  return brazilHolidaysBetween(
    firstDay,
    endDay,
    calendar.holidayCategories.filter(isHolidayCategory)
  ).map((holiday) => {
    const startsAt = new Date(`${holiday.date}T00:00:00.000Z`)
    const endsAt = new Date(startsAt.getTime() + DAY_MS)
    const { start, end } = serializeEventTimes({
      allDay: true,
      startsAt,
      endsAt,
    })
    return {
      startsAt,
      id: holiday.id,
      dto: {
        id: holiday.id,
        calendarId: calendar.id,
        title: holiday.name,
        description: holiday.description,
        allDay: true,
        links: [] as string[],
        start,
        end,
        createdBy: null,
        canEdit: false,
        canDelete: false,
        eventId: holiday.id,
        series: null as SeriesDto | null,
      },
    }
  })
}

async function findAuthor(userId: string | null) {
  if (!userId) return null
  const [row] = await getDb()
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(eq(users.id, userId))
  return row ?? null
}

/**
 * An event or series of the space in a calendar the viewer sees, or 404.
 * Override rows are only reachable through their series. `lock` holds the
 * row until the transaction ends, so concurrent edits of a series queue.
 */
async function findEvent(
  executor: Executor,
  organizationId: string,
  eventId: string,
  viewer: Viewer,
  lock = false
) {
  const query = executor
    .select({
      event: eventColumns,
      calendar: calendarColumns,
    })
    .from(events)
    .innerJoin(calendars, eq(calendars.id, events.calendarId))
    .where(
      and(
        eq(events.organizationId, organizationId),
        eq(events.id, eventId),
        isNull(events.seriesId),
        visibleTo(organizationId, viewer)
      )
    )
    .limit(1)
  const [row] = await (lock ? query.for("update", { of: events }) : query)
  if (!row) throw new ApiError(404, "NOT_FOUND", "Event not found")
  return row
}

function parseOccurrence(value: string | undefined) {
  return value === undefined ? undefined : new Date(value)
}

/** The series of a row that is a master (null for a single event). */
function seriesOfRow(row: EventRow): SeriesDto | null {
  return isMaster(row) ? seriesDto(row, row.startsAt, false) : null
}

function authorOf(event: EventRow, name: string | null) {
  return event.createdBy && name !== null ? { id: event.createdBy, name } : null
}

/** The calendar columns an audit entry needs: its ref and who may read it. */
type AuditCalendarRow = AuditRef & {
  visibility: string
  ownerId: string | null
}

function calendarRef(calendar: AuditCalendarRow): AuditRef {
  return { id: calendar.id, name: calendar.name, color: calendar.color }
}

function auditOccurrence(
  occurrence: NonNullable<AppliedSeriesAction["occurrence"]>
) {
  return {
    start: occurrence.allDay
      ? formatDateOnly(occurrence.start)
      : occurrence.start.toISOString(),
    allDay: occurrence.allDay,
  }
}

/** The scope and occurrence of a series action; nothing for a single event. */
function auditScope(applied: AppliedSeriesAction | null): AuditDetails {
  if (!applied) return {}
  return {
    scope: applied.scope,
    ...(applied.occurrence && {
      occurrence: auditOccurrence(applied.occurrence),
    }),
  }
}

type EventAudit = {
  action: Extract<
    AuditAction,
    "event.create" | "event.delete" | "event.restore"
  >
  organizationId: string
  actor: ReturnType<typeof actorOf>
  event: { id: string; title: string }
  calendar: AuditCalendarRow
  applied?: AppliedSeriesAction | null
}

/** One entry for an event that was created, deleted or restored. */
function recordEventAudit(tx: Executor, input: EventAudit) {
  return recordAudit(tx, {
    organizationId: input.organizationId,
    actor: input.actor,
    action: input.action,
    target: { id: input.event.id, label: input.event.title },
    calendars: [input.calendar],
    details: {
      calendar: calendarRef(input.calendar),
      ...auditScope(input.applied ?? null),
    },
  })
}

/** An update entry; nothing is written when the diff is empty. */
async function recordEventUpdateAudit(
  tx: Executor,
  input: {
    organizationId: string
    actor: ReturnType<typeof actorOf>
    event: { id: string; title: string }
    before: AuditCalendarRow
    after: AuditCalendarRow
    changes: StoredChange[]
    applied?: AppliedSeriesAction | null
  }
) {
  if (input.changes.length === 0) return
  const refs = new Map(
    [input.before, input.after].map((row) => [row.id, calendarRef(row)])
  )
  await recordAudit(tx, {
    organizationId: input.organizationId,
    actor: input.actor,
    action: "event.update",
    target: { id: input.event.id, label: input.event.title },
    calendars: [input.before, input.after],
    details: {
      calendar: calendarRef(input.after),
      changes: auditEventChanges(input.changes, refs),
      ...auditScope(input.applied ?? null),
    },
  })
}

function invalidTimeZone(): never {
  throw new ApiError(
    400,
    "INVALID_TIME_ZONE",
    "A timed series needs a time zone"
  )
}

export const eventsRoutes = new Hono<SpaceEnv>()
  .get("/", queryParams(rangeQuery), async (c) => {
    const { organizationId } = c.var.space
    const viewer = await loadViewer(c)
    const from = new Date(c.req.valid("query").from)
    const to = new Date(c.req.valid("query").to)

    const check = checkRange(from, to, MAXIMUM_EVENTS_RANGE_DAYS)
    if (check === "INVALID_RANGE") {
      throw new ApiError(400, "INVALID_INPUT", "to must be after from")
    }
    if (check === "RANGE_TOO_LARGE") {
      throw new ApiError(400, "RANGE_TOO_LARGE", "The range is too wide")
    }
    const padded = paddedRange(from, to)
    const db = getDb()
    const masters = alias(events, "masters")

    // Single events and overrides (an override carries its series' rule),
    // and the generated holidays, fetched together.
    const [singles, holidays] = await Promise.all([
      db
        .select({
          event: eventColumns,
          calendar: calendarColumns,
          authorName: users.name,
          master: {
            id: masters.id,
            recurrence: masters.recurrence,
            timeZone: masters.timeZone,
            startsAt: masters.startsAt,
          },
        })
        .from(events)
        .innerJoin(calendars, eq(calendars.id, events.calendarId))
        .leftJoin(users, eq(users.id, events.createdBy))
        .leftJoin(masters, eq(masters.id, events.seriesId))
        .where(
          and(
            eq(events.organizationId, organizationId),
            visibleTo(organizationId, viewer),
            isNull(events.recurrence),
            lt(events.startsAt, padded.endsAt),
            gt(events.endsAt, padded.startsAt)
          )
        )
        .orderBy(asc(events.startsAt), asc(events.id))
        // A hard ceiling instead of pagination (for now): the earliest win.
        .limit(MAXIMUM_EVENTS_PER_QUERY),
      holidayEvents(organizationId, viewer, padded),
    ])

    // Series that may have an occurrence in the window.
    const seriesRows = await db
      .select({
        event: eventColumns,
        calendar: calendarColumns,
        authorName: users.name,
      })
      .from(events)
      .innerJoin(calendars, eq(calendars.id, events.calendarId))
      .leftJoin(users, eq(users.id, events.createdBy))
      .where(
        and(
          eq(events.organizationId, organizationId),
          visibleTo(organizationId, viewer),
          isNotNull(events.recurrence),
          lt(events.startsAt, padded.endsAt),
          or(
            isNull(events.recurrenceEndsAt),
            gt(events.recurrenceEndsAt, padded.startsAt)
          )
        )
      )
      .orderBy(asc(events.startsAt), asc(events.id))
      .limit(MAXIMUM_EVENTS_PER_QUERY)

    const overridden = await overrideStarts(
      db,
      seriesRows.map(({ event }) => event.id)
    )

    type Item = { sortStart: number; dto: ReturnType<typeof toDto> }
    const items: Item[] = []
    for (const { event, calendar, authorName, master } of singles) {
      const series =
        master?.recurrence && event.originalStart
          ? seriesDto(
              { ...master, recurrence: master.recurrence },
              event.originalStart,
              true
            )
          : null
      items.push({
        sortStart: event.startsAt.getTime(),
        dto: toDto(
          event,
          authorOf(event, authorName),
          calendar,
          viewer,
          series
        ),
      })
    }
    for (const { event, calendar, authorName } of seriesRows) {
      if (!isMaster(event)) continue
      const exclude = new Set(overridden.get(event.id))
      for (const date of event.exdates) exclude.add(date.getTime())
      const author = authorOf(event, authorName)
      for (const occurrence of expandSeries(
        seriesInputOf(event),
        { from: padded.startsAt, to: padded.endsAt },
        { exclude, limit: MAXIMUM_EVENTS_PER_QUERY }
      )) {
        items.push({
          sortStart: occurrence.start.getTime(),
          dto: toDto(
            { ...event, startsAt: occurrence.start, endsAt: occurrence.end },
            author,
            calendar,
            viewer,
            seriesDto(event, occurrence.occurrence, false)
          ),
        })
      }
    }

    const byStart = (a: Item, b: Item) =>
      a.sortStart - b.sortStart ||
      (a.dto.id < b.dto.id ? -1 : a.dto.id > b.dto.id ? 1 : 0)
    // The cap applies to stored and expanded events; holidays (a handful per
    // window) come on top of it.
    const capped = items.toSorted(byStart).slice(0, MAXIMUM_EVENTS_PER_QUERY)
    const merged = [
      ...capped,
      ...holidays.map((holiday) => ({
        sortStart: holiday.startsAt.getTime(),
        dto: holiday.dto,
      })),
    ].toSorted(byStart)
    return c.json({ events: merged.map(({ dto }) => dto) })
  })

  .post("/", jsonBody(createBody), async (c) => {
    const { organizationId } = c.var.space
    const viewer = await loadViewer(c)
    const body = c.req.valid("json")
    const values = resolveBody(body)
    const columns = resolveSeriesColumns(
      values,
      body.recurrence ?? null,
      body.timeZone
    )
    if (!columns.ok) return invalidTimeZone()

    // A calendar they cannot see is a 404; seeing it is not enough, adding
    // needs "write" there (a private one is only theirs).
    const calendar = await findVisibleCalendar(
      getDb(),
      organizationId,
      body.calendarId,
      viewer
    )
    assertWritable(calendar)
    assertCanCreateIn(calendar, viewer)

    const row = await getDb().transaction(async (tx) => {
      const [created] = await tx
        .insert(events)
        .values({
          id: crypto.randomUUID(),
          organizationId,
          calendarId: calendar.id,
          createdBy: viewer.userId,
          ...values,
          recurrence: columns.recurrence,
          timeZone: columns.timeZone,
          recurrenceEndsAt: columns.recurrenceEndsAt,
        })
        .returning(eventColumns)
      if (!created) throw new Error("Event was not created")
      await recordActivity(tx, {
        organizationId,
        eventId: created.id,
        actorId: viewer.userId,
        action: "created",
        calendars: { from: calendar.id, to: calendar.id },
      })
      await recordEventAudit(tx, {
        action: "event.create",
        organizationId,
        actor: actorOf(c),
        event: created,
        calendar,
      })
      return created
    })

    void publishFromRequest(c, organizationId, ["events"], audienceOf(calendar))

    return c.json({
      event: toDto(
        row,
        { id: c.var.user.id, name: c.var.user.name },
        calendar,
        viewer,
        seriesOfRow(row)
      ),
    })
  })

  .put("/:id", jsonBody(updateBody), async (c) => {
    const { organizationId } = c.var.space
    const viewer = await loadViewer(c)
    const body = c.req.valid("json")
    const values = resolveBody(body)

    // One transaction, with the row locked: a series edit touches several
    // rows and must not interleave with another.
    const done = await getDb().transaction(async (tx) => {
      const found = await findEvent(
        tx,
        organizationId,
        c.req.param("id"),
        viewer,
        true
      )
      if (!canEditEvent(found.calendar, found.event, viewer)) {
        throw new ApiError(403, "FORBIDDEN", "You are not allowed to do this")
      }

      const chosen =
        body.calendarId === found.calendar.id
          ? found.calendar
          : await findVisibleCalendar(
              tx,
              organizationId,
              body.calendarId,
              viewer
            )
      assertWritable(chosen)
      // Moving into another calendar needs "write" there as well.
      if (chosen.id !== found.calendar.id) assertCanCreateIn(chosen, viewer)
      // Someone else's event must not be pulled into a private calendar,
      // where its author could no longer see it.
      if (
        chosen.visibility === "private" &&
        chosen.id !== found.calendar.id &&
        found.event.createdBy !== viewer.userId
      ) {
        throw new ApiError(403, "FORBIDDEN", "You are not allowed to do this")
      }

      if (isMaster(found.event)) {
        const edited = await editSeries(
          tx,
          {
            master: found.event,
            calendarId: chosen.id,
            values,
            rule: body.recurrence,
            timeZone: body.timeZone,
            scope: requireScope(body.scope),
            occurrence: parseOccurrence(body.occurrence),
          },
          viewer.userId
        )
        const target = { id: found.event.id, title: edited.row.title }
        if (edited.restored && edited.changes.length === 0) {
          // Nothing but the comeback: the diff alone would log nothing.
          await recordEventAudit(tx, {
            action: "event.restore",
            organizationId,
            actor: actorOf(c),
            event: target,
            calendar: chosen,
            applied: edited,
          })
        } else {
          await recordEventUpdateAudit(tx, {
            organizationId,
            actor: actorOf(c),
            event: target,
            before: found.calendar,
            after: chosen,
            changes: edited.changes,
            applied: edited,
          })
        }
        return { found, chosen, edited }
      }

      // A single event; a rule turns it into a series.
      const columns = resolveSeriesColumns(
        values,
        body.recurrence ?? null,
        body.timeZone
      )
      if (!columns.ok) return invalidTimeZone()
      const [row] = await tx
        .update(events)
        .set({
          calendarId: chosen.id,
          ...values,
          recurrence: columns.recurrence,
          timeZone: columns.timeZone,
          recurrenceEndsAt: columns.recurrenceEndsAt,
        })
        .where(eq(events.id, found.event.id))
        .returning(eventColumns)
      if (!row) throw new ApiError(404, "NOT_FOUND", "Event not found")
      const changes = diffEvent(found.event, row)
      await recordActivity(tx, {
        organizationId,
        eventId: row.id,
        actorId: viewer.userId,
        action: "updated",
        changes,
        calendars: { from: found.calendar.id, to: chosen.id },
      })
      await recordEventUpdateAudit(tx, {
        organizationId,
        actor: actorOf(c),
        event: row,
        before: found.calendar,
        after: chosen,
        changes,
      })
      return {
        found,
        chosen,
        edited: { row, series: seriesOfRow(row) },
      }
    })

    void publishFromRequest(
      c,
      organizationId,
      ["events"],
      audienceOf(done.found.calendar, done.chosen)
    )
    return c.json({
      event: toDto(
        done.edited.row,
        await findAuthor(done.edited.row.createdBy),
        done.chosen,
        viewer,
        done.edited.series
      ),
    })
  })

  .delete("/:id", queryParams(deleteQuery), async (c) => {
    const { organizationId } = c.var.space
    const viewer = await loadViewer(c)
    const query = c.req.valid("query")

    const deleted = await getDb().transaction(async (tx) => {
      const found = await findEvent(
        tx,
        organizationId,
        c.req.param("id"),
        viewer,
        true
      )
      if (!canDeleteEvent(found.calendar, found.event, viewer)) {
        throw new ApiError(403, "FORBIDDEN", "You are not allowed to do this")
      }
      let applied: AppliedSeriesAction | null = null
      if (isMaster(found.event)) {
        applied = await deleteSeries(
          tx,
          {
            master: found.event,
            scope: requireScope(query.scope),
            occurrence: parseOccurrence(query.occurrence),
          },
          viewer.userId
        )
      } else {
        // The whole row goes into the history, so an undo can put it back.
        const [stored] = await tx
          .select({ createdAt: events.createdAt })
          .from(events)
          .where(eq(events.id, found.event.id))
        if (!stored) throw new ApiError(404, "NOT_FOUND", "Event not found")
        await tx.delete(events).where(eq(events.id, found.event.id))
        await recordActivity(tx, {
          organizationId,
          eventId: found.event.id,
          actorId: viewer.userId,
          action: "deleted",
          calendars: { from: found.calendar.id, to: found.calendar.id },
          snapshot: snapshotOf({ ...found.event, createdAt: stored.createdAt }),
        })
      }
      // Nothing was removed when a series reports no applied action.
      if (!isMaster(found.event) || applied) {
        await recordEventAudit(tx, {
          action: "event.delete",
          organizationId,
          actor: actorOf(c),
          event: found.event,
          calendar: found.calendar,
          applied,
        })
      }
      return found
    })
    // Housekeeping only: a failure must not fail the delete.
    void purgeOrphans(getDb(), organizationId).catch((error: unknown) => {
      console.error(
        "[activity] purge failed:",
        error instanceof Error ? error.name : "unknown"
      )
    })
    void publishFromRequest(
      c,
      organizationId,
      ["events"],
      audienceOf(deleted.calendar)
    )
    return c.json({ ok: true })
  })

  .get("/:id/activity", async (c) => {
    const { organizationId } = c.var.space
    const viewer = await loadViewer(c)
    const db = getDb()
    const found = await findEvent(db, organizationId, c.req.param("id"), viewer)
    return c.json({
      activity: await listActivity(db, organizationId, found.event.id, viewer),
    })
  })

  // Undo of deleting a single event: same id, author, creation time and
  // history. Only within the restore window, and only for what the viewer
  // could delete today (the calendar may have changed since).
  .post("/:id/restore", async (c) => {
    const { organizationId } = c.var.space
    const viewer = await loadViewer(c)
    const eventId = c.req.param("id")

    const restored = await getDb().transaction(async (tx) => {
      const snapshot = await findRestorable(tx, organizationId, eventId)
      if (!snapshot) throw new ApiError(404, "NOT_FOUND", "Event not found")

      const calendar = await findVisibleCalendar(
        tx,
        organizationId,
        snapshot.calendarId,
        viewer
      )
      assertWritable(calendar)
      // Undoing a delete takes the right to delete it.
      if (!canDeleteEvent(calendar, snapshot, viewer)) {
        throw new ApiError(403, "FORBIDDEN", "You are not allowed to do this")
      }

      const [row] = await tx
        .insert(events)
        .values({ ...rowOfSnapshot(snapshot), id: eventId })
        .onConflictDoNothing()
        .returning(eventColumns)
      if (!row) {
        throw new ApiError(
          409,
          "ALREADY_RESTORED",
          "This event already exists again"
        )
      }
      await recordActivity(tx, {
        organizationId,
        eventId,
        actorId: viewer.userId,
        action: "restored",
        calendars: { from: calendar.id, to: calendar.id },
      })
      await recordEventAudit(tx, {
        action: "event.restore",
        organizationId,
        actor: actorOf(c),
        event: row,
        calendar,
      })
      return { row, calendar }
    })

    void publishFromRequest(
      c,
      organizationId,
      ["events"],
      audienceOf(restored.calendar)
    )
    return c.json({
      event: toDto(
        restored.row,
        await findAuthor(restored.row.createdBy),
        restored.calendar,
        viewer,
        seriesOfRow(restored.row)
      ),
    })
  })
