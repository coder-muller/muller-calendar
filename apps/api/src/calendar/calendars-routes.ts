import { and, asc, eq, sql } from "drizzle-orm"
import { Hono, type Context } from "hono"
import { z } from "zod"

import { getDb } from "../db"
import { calendarPreferences, calendars, organizations } from "../db/schema"
import { ApiError } from "../http/errors"
import { jsonBody } from "../http/validate"
import type { SpaceEnv } from "../spaces/context"
import { publishFromRequest } from "../realtime/publish"
import {
  canCreateCalendar,
  canDeleteCalendar,
  canEditCalendar,
  type Viewer,
} from "./access"
import { calendarColumns, findVisibleCalendar, visibleTo } from "./queries"
import {
  CALENDAR_COLORS,
  CALENDAR_NAME_MAX,
  CALENDAR_NAME_MIN,
  CALENDAR_VISIBILITIES,
  DEFAULT_CALENDAR_COLOR,
  isCalendarColor,
  isCalendarVisibility,
  MAXIMUM_CALENDARS_PER_SPACE,
} from "./shared"

const nameField = z
  .string()
  .trim()
  .min(CALENDAR_NAME_MIN)
  .max(CALENDAR_NAME_MAX)
const colorField = z.enum(CALENDAR_COLORS)

const createBody = z.object({
  name: nameField,
  color: colorField,
  visibility: z.enum(CALENDAR_VISIBILITIES),
})

const updateBody = z
  .object({ name: nameField.optional(), color: colorField.optional() })
  .refine((value) => value.name !== undefined || value.color !== undefined, {
    message: "Nothing to update",
  })

const hiddenBody = z.object({ hidden: z.boolean() })

type CalendarRow = {
  id: string
  name: string
  color: string
  visibility: string
  ownerId: string | null
  createdBy: string | null
}

function viewerOf(c: Context<SpaceEnv>): Viewer {
  return { userId: c.var.user.id, permissions: c.var.space.permissions }
}

function toDto(
  row: CalendarRow,
  viewer: Viewer,
  hidden: boolean,
  sharedCount: number
) {
  const isLastShared = row.visibility === "space" && sharedCount <= 1
  return {
    id: row.id,
    name: row.name,
    // The columns are free text; a value this code never wrote falls back.
    color: isCalendarColor(row.color) ? row.color : DEFAULT_CALENDAR_COLOR,
    visibility: isCalendarVisibility(row.visibility)
      ? row.visibility
      : ("space" as const),
    // The creator of a shared calendar, the owner of a private one.
    isMine: (row.ownerId ?? row.createdBy) === viewer.userId,
    hidden,
    canEdit: canEditCalendar(row, viewer),
    canDelete: canDeleteCalendar(row, viewer, isLastShared),
  }
}

async function countShared(
  executor: Pick<ReturnType<typeof getDb>, "select">,
  organizationId: string
) {
  const [row] = await executor
    .select({ count: sql<number>`count(*)::int` })
    .from(calendars)
    .where(
      and(
        eq(calendars.organizationId, organizationId),
        eq(calendars.visibility, "space")
      )
    )
  return row?.count ?? 0
}

export const calendarsRoutes = new Hono<SpaceEnv>()
  .get("/", async (c) => {
    const { organizationId } = c.var.space
    const viewer = viewerOf(c)
    const db = getDb()

    const rows = await db
      .select({
        ...calendarColumns,
        createdAt: calendars.createdAt,
        hidden: calendarPreferences.hidden,
      })
      .from(calendars)
      .leftJoin(
        calendarPreferences,
        and(
          eq(calendarPreferences.calendarId, calendars.id),
          eq(calendarPreferences.userId, viewer.userId)
        )
      )
      .where(visibleTo(organizationId, viewer.userId))
      .orderBy(asc(calendars.createdAt), asc(calendars.id))

    const shared = rows.filter((row) => row.visibility === "space")
    const mine = rows.filter((row) => row.visibility !== "space")

    return c.json({
      calendars: [...shared, ...mine].map((row) =>
        toDto(row, viewer, row.hidden ?? false, shared.length)
      ),
    })
  })

  .post("/", jsonBody(createBody), async (c) => {
    const { organizationId } = c.var.space
    const viewer = viewerOf(c)
    const body = c.req.valid("json")

    if (!canCreateCalendar(body.visibility, viewer)) {
      throw new ApiError(403, "FORBIDDEN", "You are not allowed to do this")
    }

    const created = await getDb().transaction(async (tx) => {
      // Serializes creations in one space so the cap cannot be overshot.
      await tx
        .select({ id: organizations.id })
        .from(organizations)
        .where(eq(organizations.id, organizationId))
        .for("update")
      const [total] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(calendars)
        .where(eq(calendars.organizationId, organizationId))
      if ((total?.count ?? 0) >= MAXIMUM_CALENDARS_PER_SPACE) {
        throw new ApiError(409, "CALENDAR_LIMIT", "Calendar limit reached")
      }

      const [row] = await tx
        .insert(calendars)
        .values({
          id: crypto.randomUUID(),
          organizationId,
          name: body.name,
          color: body.color,
          visibility: body.visibility,
          ownerId: body.visibility === "private" ? viewer.userId : null,
          createdBy: viewer.userId,
        })
        .returning(calendarColumns)
      if (!row) throw new Error("Calendar was not created")
      return { row, sharedCount: await countShared(tx, organizationId) }
    })

    void publishFromRequest(c, organizationId, ["calendars"])
    return c.json({
      calendar: toDto(created.row, viewer, false, created.sharedCount),
    })
  })

  .patch("/:id", jsonBody(updateBody), async (c) => {
    const { organizationId } = c.var.space
    const viewer = viewerOf(c)
    const body = c.req.valid("json")
    const db = getDb()

    const current = await findVisibleCalendar(
      db,
      organizationId,
      c.req.param("id"),
      viewer
    )
    if (!canEditCalendar(current, viewer)) {
      throw new ApiError(403, "FORBIDDEN", "You are not allowed to do this")
    }

    const [row] = await db
      .update(calendars)
      .set({
        ...(body.name === undefined ? {} : { name: body.name }),
        ...(body.color === undefined ? {} : { color: body.color }),
      })
      .where(eq(calendars.id, current.id))
      .returning(calendarColumns)
    // Deleted between the read and the update.
    if (!row) throw new ApiError(404, "NOT_FOUND", "Calendar not found")

    const [preference] = await db
      .select({ hidden: calendarPreferences.hidden })
      .from(calendarPreferences)
      .where(
        and(
          eq(calendarPreferences.calendarId, row.id),
          eq(calendarPreferences.userId, viewer.userId)
        )
      )
    void publishFromRequest(c, organizationId, ["calendars"])
    return c.json({
      calendar: toDto(
        row,
        viewer,
        preference?.hidden ?? false,
        await countShared(db, organizationId)
      ),
    })
  })

  .put("/:id/hidden", jsonBody(hiddenBody), async (c) => {
    const viewer = viewerOf(c)
    const { hidden } = c.req.valid("json")
    const db = getDb()

    const calendar = await findVisibleCalendar(
      db,
      c.var.space.organizationId,
      c.req.param("id"),
      viewer
    )
    await db
      .insert(calendarPreferences)
      .values({ calendarId: calendar.id, userId: viewer.userId, hidden })
      .onConflictDoUpdate({
        target: [calendarPreferences.calendarId, calendarPreferences.userId],
        set: { hidden },
      })
    // Personal, but the person's other tabs and devices need to hear it.
    void publishFromRequest(c, c.var.space.organizationId, ["calendars"])
    return c.json({ ok: true })
  })

  .delete("/:id", async (c) => {
    const { organizationId } = c.var.space
    const viewer = viewerOf(c)

    await getDb().transaction(async (tx) => {
      const calendar = await findVisibleCalendar(
        tx,
        organizationId,
        c.req.param("id"),
        viewer
      )
      if (calendar.visibility === "space") {
        // Lock every shared calendar of the space: two concurrent deletes
        // queue here, so the second sees the first and cannot empty the set.
        const shared = await tx
          .select({ id: calendars.id })
          .from(calendars)
          .where(
            and(
              eq(calendars.organizationId, organizationId),
              eq(calendars.visibility, "space")
            )
          )
          .orderBy(calendars.id)
          .for("update")
        if (!shared.some((row) => row.id === calendar.id)) {
          throw new ApiError(404, "NOT_FOUND", "Calendar not found")
        }
        if (!canDeleteCalendar(calendar, viewer, false)) {
          throw new ApiError(403, "FORBIDDEN", "You are not allowed to do this")
        }
        if (shared.length <= 1) {
          throw new ApiError(
            409,
            "CALENDAR_LAST_SHARED",
            "A space keeps at least one shared calendar"
          )
        }
      }
      await tx.delete(calendars).where(eq(calendars.id, calendar.id))
    })

    // Its events go with it.
    void publishFromRequest(c, organizationId, ["calendars", "events"])
    return c.json({ ok: true })
  })
