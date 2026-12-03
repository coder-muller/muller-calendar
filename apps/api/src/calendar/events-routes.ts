import { and, asc, eq, gt, lt } from "drizzle-orm"
import { Hono } from "hono"
import { z } from "zod"

import { getDb } from "../db"
import { calendars, events, users } from "../db/schema"
import { ApiError } from "../http/errors"
import { jsonBody, queryParams } from "../http/validate"
import type { SpaceEnv } from "../spaces/context"
import { publishFromRequest } from "../realtime/publish"
import { canDeleteEvent, canEditEvent, type Viewer } from "./access"
import { brazilHolidaysBetween, isHolidayCategory } from "./holidays"
import { sanitizeLinks } from "./links"
import {
  audienceOf,
  calendarColumns,
  findVisibleCalendar,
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
  checkRange,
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

type EventBody = z.output<typeof eventBody>

type EventRow = {
  id: string
  calendarId: string
  title: string
  description: string | null
  allDay: boolean
  links: string[]
  startsAt: Date
  endsAt: Date
  createdBy: string | null
}

const eventColumns = {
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

function viewerOf(c: { var: SpaceEnv["Variables"] }): Viewer {
  return { userId: c.var.user.id, permissions: c.var.space.permissions }
}

function toDto(
  row: EventRow,
  author: { id: string; name: string } | null,
  calendar: Parameters<typeof canEditEvent>[0],
  viewer: Viewer
) {
  return {
    id: row.id,
    calendarId: row.calendarId,
    title: row.title,
    description: row.description,
    allDay: row.allDay,
    links: row.links,
    ...serializeEventTimes(row),
    createdBy: author,
    canEdit: canEditEvent(calendar, row, viewer),
    canDelete: canDeleteEvent(calendar, row, viewer),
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

/**
 * The holidays of the space's holidays calendar (if it has one) overlapping
 * the window, shaped like stored events: all-day, UTC midnight to the next.
 */
async function holidayEvents(
  organizationId: string,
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
        eq(calendars.organizationId, organizationId),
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

/** An event of the space in a calendar the viewer sees, or 404. */
async function findEvent(
  organizationId: string,
  eventId: string,
  viewer: Viewer
) {
  const [row] = await getDb()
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
        visibleTo(organizationId, viewer.userId)
      )
    )
    .limit(1)
  if (!row) throw new ApiError(404, "NOT_FOUND", "Event not found")
  return row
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

    const [rows, holidays] = await Promise.all([
      getDb()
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
            visibleTo(organizationId, viewer.userId),
            lt(events.startsAt, padded.endsAt),
            gt(events.endsAt, padded.startsAt)
          )
        )
        .orderBy(asc(events.startsAt), asc(events.id))
        // A hard ceiling instead of pagination (for now): the earliest win.
        .limit(MAXIMUM_EVENTS_PER_QUERY),
      holidayEvents(organizationId, padded),
    ])

    // Holidays come on top of the cap (a handful per window); both lists are
    // already by start, so the merge keeps the database order.
    const stored = rows.map(({ event, calendar, authorName }) => ({
      startsAt: event.startsAt,
      id: event.id,
      dto: toDto(
        event,
        event.createdBy && authorName !== null
          ? { id: event.createdBy, name: authorName }
          : null,
        calendar,
        viewer
      ),
    }))
    const merged = [...stored, ...holidays].toSorted(
      (a, b) =>
        a.startsAt.getTime() - b.startsAt.getTime() ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    )

    return c.json({ events: merged.map((item) => item.dto) })
  })

  .post("/", jsonBody(eventBody), async (c) => {
    const { organizationId } = c.var.space
    const viewer = viewerOf(c)
    const body = c.req.valid("json")
    const values = resolveBody(body)

    // Anyone may add to a calendar they see; a private one is only theirs.
    const calendar = await findVisibleCalendar(
      getDb(),
      organizationId,
      body.calendarId,
      viewer
    )
    assertWritable(calendar)

    const [row] = await getDb()
      .insert(events)
      .values({
        id: crypto.randomUUID(),
        organizationId,
        calendarId: calendar.id,
        createdBy: viewer.userId,
        ...values,
      })
      .returning(eventColumns)
    if (!row) throw new Error("Event was not created")

    void publishFromRequest(c, organizationId, ["events"], audienceOf(calendar))

    return c.json({
      event: toDto(
        row,
        { id: c.var.user.id, name: c.var.user.name },
        calendar,
        viewer
      ),
    })
  })

  .put("/:id", jsonBody(eventBody), async (c) => {
    const { organizationId } = c.var.space
    const viewer = viewerOf(c)
    const body = c.req.valid("json")
    const values = resolveBody(body)

    const current = await findEvent(organizationId, c.req.param("id"), viewer)
    if (!canEditEvent(current.calendar, current.event, viewer)) {
      throw new ApiError(403, "FORBIDDEN", "You are not allowed to do this")
    }

    const target =
      body.calendarId === current.calendar.id
        ? current.calendar
        : await findVisibleCalendar(
            getDb(),
            organizationId,
            body.calendarId,
            viewer
          )
    assertWritable(target)
    // Someone else's event must not be pulled into a private calendar, where
    // its author could no longer see it.
    if (
      target.visibility === "private" &&
      target.id !== current.calendar.id &&
      current.event.createdBy !== viewer.userId
    ) {
      throw new ApiError(403, "FORBIDDEN", "You are not allowed to do this")
    }

    const [row] = await getDb()
      .update(events)
      .set({ calendarId: target.id, ...values })
      .where(eq(events.id, current.event.id))
      .returning(eventColumns)
    // Deleted between the read and the update.
    if (!row) throw new ApiError(404, "NOT_FOUND", "Event not found")

    void publishFromRequest(
      c,
      organizationId,
      ["events"],
      audienceOf(current.calendar, target)
    )
    return c.json({
      event: toDto(row, await findAuthor(row.createdBy), target, viewer),
    })
  })

  .delete("/:id", async (c) => {
    const { organizationId } = c.var.space
    const viewer = viewerOf(c)

    const current = await findEvent(organizationId, c.req.param("id"), viewer)
    if (!canDeleteEvent(current.calendar, current.event, viewer)) {
      throw new ApiError(403, "FORBIDDEN", "You are not allowed to do this")
    }
    await getDb().delete(events).where(eq(events.id, current.event.id))
    void publishFromRequest(
      c,
      organizationId,
      ["events"],
      audienceOf(current.calendar)
    )
    return c.json({ ok: true })
  })
