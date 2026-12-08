import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  or,
  sql,
} from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { Hono } from "hono"
import { z } from "zod"

import { getDb } from "../db"
import {
  calendarPreferences,
  calendars,
  eventTemplates,
  events,
  users,
} from "../db/schema"
import {
  actorOf,
  auditEventChanges,
  calendarRef,
  recordAudit,
  snapshotDelta,
  snapshotOf as dataSnapshotOf,
  type AuditSnapshotInput,
} from "../audit/record"
import type { AuditAction, AuditDetails, AuditRef } from "../audit/shared"
import { ApiError } from "../http/errors"
import { jsonBody, queryParams } from "../http/validate"
import type { SpaceEnv } from "../spaces/context"
import type { Executor } from "../spaces/db"
import { publishFromRequest } from "../realtime/publish"
import {
  assertCanCreateIn,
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
import { importKeyAfterMove } from "./import-key"
import { sanitizeLinks } from "./links"
import {
  LOOKUP_ID_MAX,
  LOOKUP_MAX_IDS,
  parseLookupIds,
  type LookupTarget,
} from "./lookup"
import { expandSeries, recurrenceRuleSchema } from "./recurrence"
import {
  audienceOf,
  calendarColumns,
  findVisibleCalendar,
  viewerOf,
  visibleTo,
} from "./queries"
import { collectTop, type TopSource } from "./top-items"
import {
  compareUpcoming,
  comparePast,
  matchCondition,
  nameMatches,
  pageResults,
  textMatches,
  type Ranked,
} from "./search"
import {
  DAY_MS,
  EVENT_DESCRIPTION_MAX,
  EVENT_LINK_MAX,
  EVENT_TITLE_MAX,
  MAXIMUM_EVENT_DAYS,
  MAXIMUM_EVENT_LINKS,
  MAXIMUM_EVENTS_PER_QUERY,
  MAXIMUM_EVENTS_RANGE_DAYS,
  SEARCH_DEFAULT_LIMIT,
  SEARCH_MAX_LIMIT,
  SEARCH_MAX_SERIES,
  SEARCH_QUERY_MAX,
  SEARCH_SERIES_HORIZON_DAYS,
  searchTerms,
} from "./shared"
import {
  deleteSeries,
  editSeries,
  type AppliedSeriesAction,
  eventColumns,
  isMaster,
  type MasterRow,
  overrideStartsInRange,
  requireScope,
  type EventRow,
} from "./series-db"
import {
  occurrenceKey,
  resolveSeriesColumns,
  SERIES_COLUMNS_MESSAGES,
  type SeriesColumnsError,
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

const rangeQuery = z.object({
  from: z.iso.datetime({ offset: true }),
  to: z.iso.datetime({ offset: true }),
})

const searchQuery = z.object({
  q: z.string().trim().min(1).max(SEARCH_QUERY_MAX),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(SEARCH_MAX_LIMIT)
    .default(SEARCH_DEFAULT_LIMIT),
})

const lookupQuery = z.object({
  // `?ids=a&ids=b`: one id arrives as a string, several as an array.
  ids: z.preprocess(
    (value) => (typeof value === "string" ? [value] : value),
    z.array(z.string().min(1).max(LOOKUP_ID_MAX)).min(1).max(LOOKUP_MAX_IDS)
  ),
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

// Only a new event can name the template it was made from (usage counting).
const createEventBody = createBody.extend({
  templateId: z.string().min(1).max(100).optional(),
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

/**
 * What a range response needs of a stored event: nothing of the series
 * bookkeeping (organization, exdates, rule) unless the row is a master, so
 * the thousands of rows one window returns carry as little as possible.
 */
const rangeColumns = {
  id: events.id,
  calendarId: events.calendarId,
  title: events.title,
  description: events.description,
  allDay: events.allDay,
  links: events.links,
  startsAt: events.startsAt,
  endsAt: events.endsAt,
  createdBy: events.createdBy,
}

const rangeMasterColumns = {
  ...rangeColumns,
  recurrence: events.recurrence,
  timeZone: events.timeZone,
  exdates: events.exdates,
}

/** Earliest start first, ties by id. */
function byStart(
  a: { sortStart: number; id: string },
  b: { sortStart: number; id: string }
) {
  return a.sortStart - b.sortStart || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
}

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

type Dto = ReturnType<typeof toDto>

/** A built event ranked by its start, for the search's paging. */
function rank(dto: Dto, startsAt: Date): Ranked<() => Dto> {
  return { start: startsAt.getTime(), id: dto.id, item: () => dto }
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

/**
 * The space's holidays calendar when the viewer reaches it (and, for
 * search, they have not hidden it); null when it does not exist.
 */
async function findHolidaysCalendar(
  organizationId: string,
  viewer: Viewer,
  skipHidden = false
) {
  const [calendar] = await getDb()
    .select({
      id: calendars.id,
      name: calendars.name,
      holidayCategories: calendars.holidayCategories,
    })
    .from(calendars)
    .leftJoin(
      calendarPreferences,
      and(
        eq(calendarPreferences.calendarId, calendars.id),
        eq(calendarPreferences.userId, viewer.userId)
      )
    )
    .where(
      and(
        // Hidden from this viewer: no holidays at all for them.
        visibleTo(organizationId, viewer),
        eq(calendars.kind, "holidays"),
        skipHidden ? sql`${calendarPreferences.hidden} is not true` : undefined
      )
    )
    .limit(1)
  return calendar?.holidayCategories ? calendar : null
}

/** Holidays overlapping the window, shaped like stored events: all-day, UTC midnight to the next. */
function holidayItems(
  calendar: NonNullable<Awaited<ReturnType<typeof findHolidaysCalendar>>>,
  window: { startsAt: Date; endsAt: Date }
) {
  const { firstDay, endDay } = utcDayWindow(window)
  return brazilHolidaysBetween(
    firstDay,
    endDay,
    (calendar.holidayCategories ?? []).filter(isHolidayCategory)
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
      endsAt,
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

/** The holidays of the space's holidays calendar (if it has one) overlapping the window. */
async function holidayEvents(
  organizationId: string,
  viewer: Viewer,
  window: { startsAt: Date; endsAt: Date }
) {
  const calendar = await findHolidaysCalendar(organizationId, viewer)
  return calendar ? holidayItems(calendar, window) : []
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

function authorOf(event: { createdBy: string | null }, name: string | null) {
  return event.createdBy && name !== null ? { id: event.createdBy, name } : null
}

/** The calendar columns an audit entry needs: its ref and who may read it. */
type AuditCalendarRow = AuditRef & {
  visibility: string
  ownerId: string | null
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
  snapshot?: AuditSnapshotInput | null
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
    snapshot: input.snapshot,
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
    snapshot?: AuditSnapshotInput | null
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
    snapshot: input.snapshot,
  })
}

function invalidSeries(reason: SeriesColumnsError): never {
  throw new ApiError(400, reason, SERIES_COLUMNS_MESSAGES[reason])
}

export const eventsRoutes = new Hono<SpaceEnv>()
  .get("/", queryParams(rangeQuery), async (c) => {
    const { organizationId } = c.var.space
    const viewer = viewerOf(c)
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
    // the series that may have an occurrence in the window, the overrides
    // that exclude occurrences of those series, and the generated holidays,
    // fetched together.
    const [singles, seriesRows, overridden, holidays, calendarRows] =
      await Promise.all([
        db
          .select({
            event: { ...rangeColumns, originalStart: events.originalStart },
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
              // No event outlasts MAXIMUM_EVENT_DAYS, so one that overlaps the
              // window started less than that before it (an event of exactly
              // that length does: its end is past the window start). This lets
              // the index skip everything older.
              gt(
                events.startsAt,
                new Date(
                  padded.startsAt.getTime() - MAXIMUM_EVENT_DAYS * DAY_MS
                )
              ),
              gt(events.endsAt, padded.startsAt)
            )
          )
          .orderBy(asc(events.startsAt), asc(events.id))
          // A hard ceiling instead of pagination (for now): the earliest win.
          .limit(MAXIMUM_EVENTS_PER_QUERY),
        // Series that may have an occurrence in the window.
        db
          .select({ event: rangeMasterColumns, authorName: users.name })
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
          .limit(MAXIMUM_EVENTS_PER_QUERY),
        overrideStartsInRange(db, organizationId, padded),
        holidayEvents(organizationId, viewer, padded),
        // The calendars once, instead of their columns on every event row.
        db
          .select(calendarColumns)
          .from(calendars)
          .where(visibleTo(organizationId, viewer)),
      ])
    const calendarById = new Map(calendarRows.map((row) => [row.id, row]))

    // Rows and occurrences are ranked by start, then id, before any response
    // object exists: only what survives the cap is built (`build`).
    type Item = {
      sortStart: number
      id: string
      build: () => ReturnType<typeof toDto>
    }
    const items: Item[] = []
    for (const { event, authorName, master } of singles) {
      const calendar = calendarById.get(event.calendarId)
      if (!calendar) continue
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
        id: series
          ? occurrenceKey(series.id, event.originalStart ?? event.startsAt)
          : event.id,
        build: () =>
          toDto(event, authorOf(event, authorName), calendar, viewer, series),
      })
    }
    // The earliest MAXIMUM_EVENTS_PER_QUERY of stored and expanded events
    // win. Series come by master start, so once the cutoff (the start of the
    // cap-th earliest item so far) is before everything a series could still
    // produce, neither it nor any later series can enter the response.
    // Nothing starts before its master, nor (by the duration cap and a day
    // of zone margin) more than that before the window.
    const earliestStart =
      padded.startsAt.getTime() - (MAXIMUM_EVENT_DAYS + 1) * DAY_MS
    const sources: TopSource<Item>[] = []
    for (const { event: row, authorName } of seriesRows) {
      const calendar = calendarById.get(row.calendarId)
      if (!calendar || row.recurrence === null) continue
      const event = { ...row, recurrence: row.recurrence }
      sources.push({
        bound: Math.max(event.startsAt.getTime(), earliestStart),
        expand: (cutoff) => {
          const exclude = new Set(overridden.get(event.id))
          for (const date of event.exdates) exclude.add(date.getTime())
          const author = authorOf(event, authorName)
          return expandSeries(
            seriesInputOf(event),
            { from: padded.startsAt, to: padded.endsAt },
            {
              exclude,
              limit: MAXIMUM_EVENTS_PER_QUERY,
              // Anything starting after the cutoff cannot make the cut.
              startsBefore: cutoff === null ? undefined : cutoff + 1,
            }
          ).map((occurrence) => ({
            sortStart: occurrence.start.getTime(),
            id: occurrenceKey(event.id, occurrence.occurrence),
            build: () =>
              toDto(
                {
                  ...event,
                  startsAt: occurrence.start,
                  endsAt: occurrence.end,
                },
                author,
                calendar,
                viewer,
                seriesDto(event, occurrence.occurrence, false)
              ),
          }))
        },
      })
    }

    // The cap applies to stored and expanded events; holidays (a handful per
    // window) come on top of it.
    const capped = collectTop(items, sources, {
      limit: MAXIMUM_EVENTS_PER_QUERY,
      compare: byStart,
      startOf: (item) => item.sortStart,
      beyond: (bound, cutoff) => bound > cutoff,
    })
    const merged = [
      ...capped.map((item) => ({
        sortStart: item.sortStart,
        id: item.id,
        dto: item.build(),
      })),
      ...holidays.map((holiday) => ({
        sortStart: holiday.startsAt.getTime(),
        id: holiday.dto.id,
        dto: holiday.dto,
      })),
    ].toSorted(byStart)
    return c.json({ events: merged.map(({ dto }) => dto) })
  })

  .get("/search", queryParams(searchQuery), async (c) => {
    const { organizationId } = c.var.space
    const viewer = viewerOf(c)
    const { q, limit } = c.req.valid("query")
    const terms = searchTerms(q)
    const now = new Date()
    const nowMs = now.getTime()
    const horizonMs = SEARCH_SERIES_HORIZON_DAYS * DAY_MS
    const db = getDb()
    const masters = alias(events, "masters")

    // The calendars the viewer sees and has not hidden (a handful), with, per
    // term, whether the calendar's name holds it. Resolving them first keeps
    // the event queries on `events` alone, so the planner can use the trigram
    // index or the start order without joining calendars row by row.
    const [calendarRows, holidaysCalendar] = await Promise.all([
      db
        .select({
          calendar: calendarColumns,
          named: nameMatches(calendars.name, terms),
        })
        .from(calendars)
        .leftJoin(
          calendarPreferences,
          and(
            eq(calendarPreferences.calendarId, calendars.id),
            eq(calendarPreferences.userId, viewer.userId)
          )
        )
        .where(
          and(
            visibleTo(organizationId, viewer),
            sql`${calendarPreferences.hidden} is not true`
          )
        ),
      findHolidaysCalendar(organizationId, viewer, true),
    ])
    const calendarById = new Map(
      calendarRows.map(({ calendar }) => [calendar.id, calendar])
    )
    const namedIds = terms.map((_, index) =>
      calendarRows
        .filter(({ named }) => named[index])
        .map(({ calendar }) => calendar.id)
    )

    // Rows of calendars the viewer sees and has not hidden, whose title,
    // description, links or calendar name hold every term.
    const matches = and(
      eq(events.organizationId, organizationId),
      inArray(events.calendarId, [...calendarById.keys()]),
      matchCondition(terms, events.searchText, events.calendarId, namedIds)
    )

    // Singles and overrides of one bucket; `limit + 1` makes `hasMore` exact.
    // An event ends after now only if it started less than the longest
    // duration ago; one that ended by now started before now: both bounds let
    // the start index skip the rest of the history.
    const singlesOf = (upcoming: boolean) =>
      db
        .select({
          event: eventColumns,
          authorName: users.name,
          master: {
            id: masters.id,
            recurrence: masters.recurrence,
            timeZone: masters.timeZone,
            startsAt: masters.startsAt,
          },
        })
        .from(events)
        .leftJoin(users, eq(users.id, events.createdBy))
        .leftJoin(masters, eq(masters.id, events.seriesId))
        .where(
          and(
            matches,
            isNull(events.recurrence),
            upcoming
              ? and(
                  gt(events.endsAt, now),
                  gt(
                    events.startsAt,
                    new Date(nowMs - MAXIMUM_EVENT_DAYS * DAY_MS)
                  )
                )
              : and(lte(events.endsAt, now), lt(events.startsAt, now))
          )
        )
        .orderBy(
          upcoming ? asc(events.startsAt) : desc(events.startsAt),
          asc(events.id)
        )
        .limit(limit + 1)

    const seeNothing = calendarById.size === 0
    const [upcomingRows, pastRows, seriesRows] = await Promise.all([
      seeNothing ? [] : singlesOf(true),
      seeNothing ? [] : singlesOf(false),
      seeNothing
        ? []
        : db
            .select({
              event: eventColumns,
              authorName: users.name,
              recurrenceEndsAt: events.recurrenceEndsAt,
              // The original starts of the series' overrides, as epoch
              // milliseconds: they exclude occurrences, and reading them with
              // the series saves a round trip after it (served by
              // events_seriesId_originalStart_unique).
              overrideStarts: sql<number[] | null>`(
                select array_agg(round(extract(epoch from "override_starts"."original_start") * 1000)::float8)
                from ${events} as "override_starts"
                where "override_starts"."series_id" = ${events.id}
              )`,
            })
            .from(events)
            .leftJoin(users, eq(users.id, events.createdBy))
            .where(
              and(
                matches,
                isNotNull(events.recurrence),
                // A series over before the horizon has nothing to show.
                or(
                  isNull(events.recurrenceEndsAt),
                  gt(events.recurrenceEndsAt, new Date(nowMs - horizonMs))
                )
              )
            )
            // Past the cap, the most recently started series win: they are the
            // likeliest to have occurrences near now.
            .orderBy(desc(events.startsAt), asc(events.id))
            .limit(SEARCH_MAX_SERIES),
    ])

    const overridden = new Map(
      seriesRows.map(({ event, overrideStarts }) => [
        event.id,
        new Set((overrideStarts ?? []).map(Number)),
      ])
    )

    // Results are ranked before any response object exists (`Ranked.item` is
    // the builder), so only the page itself is ever built.
    type Result = Ranked<() => Dto>
    const upcoming: Result[] = []
    const past: Result[] = []

    for (const [rows, bucket] of [
      [upcomingRows, upcoming],
      [pastRows, past],
    ] as const) {
      for (const { event, authorName, master } of rows) {
        const calendar = calendarById.get(event.calendarId)
        if (!calendar) continue
        const series =
          master?.recurrence && event.originalStart
            ? seriesDto(
                { ...master, recurrence: master.recurrence },
                event.originalStart,
                true
              )
            : null
        bucket.push(
          rank(
            toDto(event, authorOf(event, authorName), calendar, viewer, series),
            event.startsAt
          )
        )
      }
    }

    if (holidaysCalendar) {
      const holidays = holidayItems(holidaysCalendar, {
        startsAt: new Date(nowMs - 365 * DAY_MS),
        endsAt: new Date(nowMs + 365 * DAY_MS),
      }).filter((holiday) =>
        textMatches(terms, holiday.dto.title, holidaysCalendar.name)
      )
      for (const holiday of holidays) {
        const ranked = rank(holiday.dto, holiday.startsAt)
        if (holiday.endsAt.getTime() > nowMs) upcoming.push(ranked)
        else past.push(ranked)
      }
    }

    // Every occurrence is its own result: upcoming ones from now on, past
    // ones back from now (the last `limit + 1` are the latest).
    const masterRows: {
      event: MasterRow
      calendar: NonNullable<ReturnType<typeof calendarById.get>>
      authorName: string | null
      recurrenceEndsAt: Date | null
    }[] = []
    for (const { event, authorName, recurrenceEndsAt } of seriesRows) {
      const calendar = calendarById.get(event.calendarId)
      if (calendar && isMaster(event)) {
        masterRows.push({ event, calendar, authorName, recurrenceEndsAt })
      }
    }
    const resultOf = (
      { event, calendar, authorName }: (typeof masterRows)[number],
      occurrence: ReturnType<typeof expandSeries>[number]
    ): Result => ({
      start: occurrence.start.getTime(),
      id: occurrenceKey(event.id, occurrence.occurrence),
      item: () =>
        toDto(
          { ...event, startsAt: occurrence.start, endsAt: occurrence.end },
          authorOf(event, authorName),
          calendar,
          viewer,
          seriesDto(event, occurrence.occurrence, false)
        ),
    })
    const excludedOf = (event: MasterRow) => {
      const exclude = new Set(overridden.get(event.id))
      for (const date of event.exdates) exclude.add(date.getTime())
      return exclude
    }

    // Only the soonest `limit + 1` upcoming results matter (the page, plus
    // one to tell `hasMore`), so a series whose earliest possible occurrence
    // is after the current cutoff (the start of the `limit + 1`-th soonest so
    // far) is never expanded, and the rest stop at it. Series are tried by
    // earliest possible start: nothing starts before the series or, to still
    // be upcoming, more than its duration before now.
    const upcomingSources: TopSource<Result>[] = masterRows
      .map((row) => ({
        bound: Math.max(
          row.event.startsAt.getTime(),
          nowMs - (row.event.endsAt.getTime() - row.event.startsAt.getTime())
        ),
        row,
      }))
      .toSorted((a, b) => a.bound - b.bound)
      .map(({ bound, row }) => ({
        bound,
        expand: (cutoff) =>
          expandSeries(
            seriesInputOf(row.event),
            { from: now, to: new Date(nowMs + horizonMs) },
            {
              exclude: excludedOf(row.event),
              limit: limit + 1,
              startsBefore: cutoff === null ? undefined : cutoff + 1,
            }
          ).map((occurrence) => resultOf(row, occurrence)),
      }))
    const upcomingItems = collectTop(upcoming, upcomingSources, {
      limit: limit + 1,
      compare: compareUpcoming,
      startOf: (ranked) => ranked.start,
      beyond: (bound, cutoff) => bound > cutoff,
    })

    // Past results only fill what upcoming leaves of the page, plus one to
    // tell `hasMore`. So only the latest `pastNeeded` past items matter; a
    // series whose latest possible occurrence is before the current cutoff
    // (the pastNeeded-th latest so far) cannot change them. Series are tried
    // latest-ending first so the cutoff tightens quickly.
    const pastNeeded = Math.max(0, limit + 1 - upcomingItems.length)
    const pastSources: TopSource<Result>[] = masterRows
      .map((row) => ({
        // Nothing past starts after now or after the series' last end.
        bound: Math.min(
          nowMs,
          row.recurrenceEndsAt?.getTime() ?? Number.POSITIVE_INFINITY
        ),
        row,
      }))
      .toSorted((a, b) => b.bound - a.bound)
      .map(({ bound, row }) => ({
        bound,
        expand: (cutoff) => {
          const pastFrom = Math.max(
            row.event.startsAt.getTime(),
            nowMs - horizonMs,
            // Occurrences starting before the cutoff cannot place.
            cutoff ?? Number.NEGATIVE_INFINITY
          )
          const ended = expandSeries(
            seriesInputOf(row.event),
            { from: new Date(pastFrom), to: now },
            // Daily is the finest rule: at most one a day over the horizon.
            {
              exclude: excludedOf(row.event),
              limit: SEARCH_SERIES_HORIZON_DAYS + 2,
            }
          ).filter((occurrence) => occurrence.end.getTime() <= nowMs)
          return ended.slice(-(limit + 1)).map((o) => resultOf(row, o))
        },
      }))
    const pastItems = collectTop(past, pastSources, {
      limit: pastNeeded,
      compare: comparePast,
      startOf: (ranked) => ranked.start,
      beyond: (bound, cutoff) => bound < cutoff,
    })

    const { items, hasMore } = pageResults(upcomingItems, pastItems, limit)
    // Series past the cap were never expanded: there may be more.
    const capped = seriesRows.length >= SEARCH_MAX_SERIES
    return c.json({
      events: items.map((build) => build()),
      hasMore: hasMore || capped,
    })
  })

  // The current state of a few events by the ids the list answers with (a
  // search result remembered earlier, say), wherever they are in time now.
  // Same rows, rules and shape as `GET /`: an id that is deleted, hidden from
  // the viewer, cancelled, past its series' end or malformed is just absent.
  .get("/lookup", queryParams(lookupQuery), async (c) => {
    const { organizationId } = c.var.space
    const viewer = viewerOf(c)
    const targets = parseLookupIds(c.req.valid("query").ids)
    const db = getDb()
    const masters = alias(events, "masters")

    const singleIds: string[] = []
    const occurrenceTargets: Extract<LookupTarget, { kind: "occurrence" }>[] =
      []
    const holidayTargets: Extract<LookupTarget, { kind: "holiday" }>[] = []
    for (const target of targets) {
      if (target.kind === "event") singleIds.push(target.id)
      else if (target.kind === "occurrence") occurrenceTargets.push(target)
      else holidayTargets.push(target)
    }

    // A single event is its row (never a series or an exception, whose ids
    // are occurrence keys); an exception row is found by its series and the
    // original start the key carries.
    const stored = or(
      singleIds.length > 0
        ? and(
            inArray(events.id, singleIds),
            isNull(events.seriesId),
            isNull(events.recurrence)
          )
        : undefined,
      ...occurrenceTargets.map((target) =>
        and(
          eq(events.seriesId, target.seriesId),
          eq(events.originalStart, target.originalStart)
        )
      )
    )
    const seriesIds = [
      ...new Set(occurrenceTargets.map((target) => target.seriesId)),
    ]

    const [singles, seriesRows, overrideRows, holidaysCalendar, calendarRows] =
      await Promise.all([
        stored
          ? db
              .select({
                event: { ...rangeColumns, originalStart: events.originalStart },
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
                  stored
                )
              )
          : [],
        seriesIds.length > 0
          ? db
              .select({ event: rangeMasterColumns, authorName: users.name })
              .from(events)
              .innerJoin(calendars, eq(calendars.id, events.calendarId))
              .leftJoin(users, eq(users.id, events.createdBy))
              .where(
                and(
                  eq(events.organizationId, organizationId),
                  visibleTo(organizationId, viewer),
                  inArray(events.id, seriesIds),
                  isNotNull(events.recurrence)
                )
              )
          : [],
        // Every exception of those series, seen or not: one the viewer cannot
        // see (moved into a private calendar) still replaces its occurrence,
        // which must not reappear from the rule.
        seriesIds.length > 0
          ? db
              .select({
                seriesId: events.seriesId,
                originalStart: events.originalStart,
              })
              .from(events)
              .where(
                and(
                  eq(events.organizationId, organizationId),
                  inArray(events.seriesId, seriesIds)
                )
              )
          : [],
        holidayTargets.length > 0
          ? findHolidaysCalendar(organizationId, viewer)
          : null,
        db
          .select(calendarColumns)
          .from(calendars)
          .where(visibleTo(organizationId, viewer)),
      ])
    const calendarById = new Map(calendarRows.map((row) => [row.id, row]))

    const found: { sortStart: number; id: string; dto: Dto }[] = []
    const replaced = new Set(
      overrideRows.flatMap(({ seriesId, originalStart }) =>
        seriesId && originalStart
          ? [occurrenceKey(seriesId, originalStart)]
          : []
      )
    )
    for (const { event, authorName, master } of singles) {
      const calendar = calendarById.get(event.calendarId)
      if (!calendar) continue
      const series =
        master?.recurrence && event.originalStart
          ? seriesDto(
              { ...master, recurrence: master.recurrence },
              event.originalStart,
              true
            )
          : null
      const dto = toDto(
        event,
        authorOf(event, authorName),
        calendar,
        viewer,
        series
      )
      found.push({ sortStart: event.startsAt.getTime(), id: dto.id, dto })
    }

    // An occurrence with no stored exception is generated from its series,
    // unless the series cancelled it (an exdate), ended before it or is gone.
    const seriesById = new Map(seriesRows.map((row) => [row.event.id, row]))
    for (const { seriesId, originalStart } of occurrenceTargets) {
      if (replaced.has(occurrenceKey(seriesId, originalStart))) continue
      const row = seriesById.get(seriesId)
      if (!row || row.event.recurrence === null) continue
      const event = { ...row.event, recurrence: row.event.recurrence }
      const calendar = calendarById.get(event.calendarId)
      if (!calendar) continue
      const at = originalStart.getTime()
      if (event.exdates.some((date) => date.getTime() === at)) continue
      const occurrence = expandSeries(
        seriesInputOf(event),
        { from: originalStart, to: new Date(at + 1) },
        { limit: LOOKUP_MAX_IDS }
      ).find((candidate) => candidate.occurrence.getTime() === at)
      if (!occurrence) continue
      const dto = toDto(
        { ...event, startsAt: occurrence.start, endsAt: occurrence.end },
        authorOf(event, row.authorName),
        calendar,
        viewer,
        seriesDto(event, occurrence.occurrence, false)
      )
      found.push({ sortStart: occurrence.start.getTime(), id: dto.id, dto })
    }

    // Holidays are generated, not stored: rebuilt for their own day.
    if (holidaysCalendar) {
      for (const { id, date } of holidayTargets) {
        const startsAt = new Date(`${date}T00:00:00.000Z`)
        const holiday = holidayItems(holidaysCalendar, {
          startsAt,
          endsAt: new Date(startsAt.getTime() + DAY_MS),
        }).find((item) => item.id === id)
        if (holiday) {
          found.push({
            sortStart: holiday.startsAt.getTime(),
            id: holiday.id,
            dto: holiday.dto,
          })
        }
      }
    }

    return c.json({ events: found.toSorted(byStart).map(({ dto }) => dto) })
  })

  .post("/", jsonBody(createEventBody), async (c) => {
    const { organizationId } = c.var.space
    const viewer = viewerOf(c)
    const body = c.req.valid("json")
    const values = resolveBody(body)
    const columns = resolveSeriesColumns(
      values,
      body.recurrence ?? null,
      body.timeZone
    )
    if (!columns.ok) return invalidSeries(columns.reason)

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

    let templateUsed = false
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
        snapshot: { after: dataSnapshotOf(created) },
      })
      // A template of another space (or none) is ignored: it never fails
      // the event. Not audited.
      if (body.templateId) {
        const used = await tx
          .update(eventTemplates)
          .set({
            useCount: sql`${eventTemplates.useCount} + 1`,
            lastUsedAt: new Date(),
          })
          .where(
            and(
              eq(eventTemplates.id, body.templateId),
              eq(eventTemplates.organizationId, organizationId)
            )
          )
          .returning({ id: eventTemplates.id })
        templateUsed = used.length > 0
      }
      return created
    })

    void publishFromRequest(c, organizationId, ["events"], audienceOf(calendar))
    // The templates list is ordered by use, for the whole space.
    if (templateUsed) {
      void publishFromRequest(c, organizationId, ["templates"], "space")
    }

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
    const viewer = viewerOf(c)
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
            snapshot: edited.snapshot,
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
            snapshot: edited.snapshot,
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
      if (!columns.ok) return invalidSeries(columns.reason)
      const [row] = await tx
        .update(events)
        .set({
          calendarId: chosen.id,
          ...(chosen.id === found.calendar.id
            ? {}
            : { importKey: importKeyAfterMove(chosen.id) }),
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
        snapshot: snapshotDelta(found.event, row),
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
    const viewer = viewerOf(c)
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
      let snapshot: AuditSnapshotInput | null = null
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
        snapshot = applied?.snapshot ?? null
      } else {
        snapshot = { before: dataSnapshotOf(found.event) }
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
          snapshot,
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
    const viewer = viewerOf(c)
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
    const viewer = viewerOf(c)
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
        snapshot: { after: dataSnapshotOf(row) },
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
