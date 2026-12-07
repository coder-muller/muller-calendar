import { and, asc, eq, sql } from "drizzle-orm"
import { Hono } from "hono"
import { z } from "zod"

import { getDb } from "../db"
import {
  actorOf,
  recordAudit,
  snapshotDelta,
  snapshotOf,
  type AuditSnapshotInput,
} from "../audit/record"
import type { AuditAction, AuditChange, AuditRef } from "../audit/shared"
import {
  calendarPreferences,
  calendars,
  events,
  organizations,
  roleCalendarAccess,
} from "../db/schema"
import { ApiError } from "../http/errors"
import { jsonBody } from "../http/validate"
import type { SpaceEnv } from "../spaces/context"
import type { Executor } from "../spaces/db"
import { publishFromRequest } from "../realtime/publish"
import {
  canCreateCalendar,
  canDeleteCalendar,
  calendarLevel,
  canEditCalendar,
  type Viewer,
} from "./access"
import { insertDefaultCalendar } from "./db"
import { eventColumns, type EventRow } from "./series-db"
import {
  audienceOf,
  calendarColumns,
  findVisibleCalendar,
  loadViewer,
  visibleTo,
} from "./queries"
import {
  CALENDAR_COLORS,
  CALENDAR_NAME_MAX,
  CALENDAR_NAME_MIN,
  CALENDAR_VISIBILITIES,
  DEFAULT_CALENDAR_COLOR,
  isCalendarColor,
  isCalendarKind,
  isCalendarVisibility,
  MAXIMUM_CALENDARS_PER_SPACE,
  MAXIMUM_PRIVATE_CALENDARS_PER_USER,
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

// `null` shows every calendar again.
const visibilityBody = z.object({ onlyId: z.string().min(1).nullable() })

type CalendarRow = {
  id: string
  name: string
  color: string
  visibility: string
  kind: string
  ownerId: string | null
  createdBy: string | null
}

function calendarRef(calendar: {
  id: string
  name: string
  color: string
}): AuditRef {
  return { id: calendar.id, name: calendar.name, color: calendar.color }
}

/** One entry for a calendar; the calendar also decides who may read it. */
function recordCalendarAudit(
  tx: Executor,
  c: Parameters<typeof actorOf>[0],
  input: {
    action: Extract<AuditAction, `calendar.${string}`>
    organizationId: string
    calendar: CalendarRow
    extra?: { changes?: AuditChange[]; count?: number }
    snapshot?: AuditSnapshotInput | null
  }
) {
  return recordAudit(tx, {
    organizationId: input.organizationId,
    actor: actorOf(c),
    action: input.action,
    target: { id: input.calendar.id, label: input.calendar.name },
    calendars: [input.calendar],
    details: { calendar: calendarRef(input.calendar), ...input.extra },
    snapshot: input.snapshot,
  })
}

function toDto(
  row: CalendarRow,
  viewer: Viewer,
  hidden: boolean,
  sharedCount: number
) {
  const isHolidays = row.kind === "holidays"
  const isLastShared = row.visibility === "space" && sharedCount <= 1
  return {
    id: row.id,
    name: row.name,
    // The columns are free text; a value this code never wrote falls back.
    color: isCalendarColor(row.color) ? row.color : DEFAULT_CALENDAR_COLOR,
    visibility: isCalendarVisibility(row.visibility)
      ? row.visibility
      : ("space" as const),
    kind: isCalendarKind(row.kind) ? row.kind : ("standard" as const),
    // The caller's level here; every row sent is one they can see.
    access: calendarLevel(row, viewer) ?? ("read" as const),
    // The creator of a shared calendar, the owner of a private one. The
    // holidays calendar is managed from the space settings, never "mine".
    isMine: !isHolidays && (row.ownerId ?? row.createdBy) === viewer.userId,
    hidden,
    canEdit: !isHolidays && canEditCalendar(row, viewer),
    canDelete: !isHolidays && canDeleteCalendar(row, viewer, isLastShared),
  }
}

/**
 * Shared calendars people manage themselves: the generated holidays calendar
 * is not one (it must not satisfy the "keep one shared calendar" rule, nor
 * use up the cap).
 */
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
        eq(calendars.visibility, "space"),
        eq(calendars.kind, "standard")
      )
    )
  return row?.count ?? 0
}

/** Creates the default shared calendar unless one exists, race-free. */
async function ensureDefaultCalendar(organizationId: string, userId: string) {
  await getDb().transaction(async (tx) => {
    await lockSpace(tx, organizationId)
    if ((await countShared(tx, organizationId)) === 0) {
      await insertDefaultCalendar(tx, organizationId, userId)
    }
  })
}

/** Serializes calendar creations in one space (the org row is the mutex). */
async function lockSpace(
  tx: Pick<ReturnType<typeof getDb>, "select">,
  organizationId: string
) {
  await tx
    .select({ id: organizations.id })
    .from(organizations)
    .where(eq(organizations.id, organizationId))
    .for("update")
}

/**
 * The most events one calendar deletion keeps in its audit snapshot: a
 * calendar can hold far more, and the snapshot is a single row kept forever.
 * Past it the snapshot says `truncated` and the real `eventCount`.
 */
const MAXIMUM_SNAPSHOT_EVENTS = 5000

/** The events of a deleted calendar as the snapshot keeps them. */
export function eventsSnapshot(rows: EventRow[], total: number) {
  return {
    events: rows.map((row) => snapshotOf(row)),
    ...(total > rows.length && { truncated: true, eventCount: total }),
  }
}

/**
 * Creates a calendar inside the caller's transaction: serializes creations in
 * the space (the caps cannot be overshot), enforces both caps and audits it.
 * The caller checks `canCreateCalendar` first and publishes after commit.
 */
export async function createCalendarWithCaps(
  tx: Executor,
  c: Parameters<typeof actorOf>[0],
  input: {
    organizationId: string
    viewer: Viewer
    body: z.infer<typeof createBody>
  }
) {
  const { organizationId, viewer, body } = input
  await lockSpace(tx, organizationId)
  if (body.visibility === "private") {
    // Per owner: one person cannot fill the space with private calendars.
    const [owned] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(calendars)
      .where(
        and(
          eq(calendars.organizationId, organizationId),
          eq(calendars.visibility, "private"),
          eq(calendars.ownerId, viewer.userId)
        )
      )
    if ((owned?.count ?? 0) >= MAXIMUM_PRIVATE_CALENDARS_PER_USER) {
      throw new ApiError(
        409,
        "PRIVATE_CALENDAR_LIMIT",
        "Private calendar limit reached"
      )
    }
  } else if (
    // Shared only: counting private ones would leak that they exist.
    (await countShared(tx, organizationId)) >= MAXIMUM_CALENDARS_PER_SPACE
  ) {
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
  await recordCalendarAudit(tx, c, {
    action: "calendar.create",
    organizationId,
    calendar: row,
    snapshot: { after: snapshotOf(row) },
  })
  return { row, sharedCount: await countShared(tx, organizationId) }
}

export const calendarsRoutes = new Hono<SpaceEnv>()
  .get("/", async (c) => {
    const { organizationId } = c.var.space
    const viewer = await loadViewer(c)
    const db = getDb()

    const selectRows = () =>
      db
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
        .where(visibleTo(organizationId, viewer))
        .orderBy(asc(calendars.createdAt), asc(calendars.id))

    // A space always keeps one shared calendar; if the creation hook failed
    // (or this ran mid-deploy), repair it before answering. Counted across
    // the whole space: a restricted viewer may simply not see any of them.
    let [sharedCount, rows] = await Promise.all([
      countShared(db, organizationId),
      selectRows(),
    ])
    if (sharedCount === 0) {
      await ensureDefaultCalendar(organizationId, viewer.userId)
      ;[sharedCount, rows] = await Promise.all([
        countShared(db, organizationId),
        selectRows(),
      ])
    }

    const shared = rows.filter(
      (row) => row.visibility === "space" && row.kind === "standard"
    )
    const holidays = rows.filter((row) => row.kind === "holidays")
    const mine = rows.filter(
      (row) => row.visibility !== "space" && row.kind !== "holidays"
    )

    return c.json({
      calendars: [...shared, ...holidays, ...mine].map((row) =>
        toDto(row, viewer, row.hidden ?? false, sharedCount)
      ),
    })
  })

  .post("/", jsonBody(createBody), async (c) => {
    const { organizationId } = c.var.space
    const viewer = await loadViewer(c)
    const body = c.req.valid("json")

    if (!canCreateCalendar(body.visibility, viewer)) {
      throw new ApiError(403, "FORBIDDEN", "You are not allowed to do this")
    }

    const created = await getDb().transaction((tx) =>
      createCalendarWithCaps(tx, c, { organizationId, viewer, body })
    )

    void publishFromRequest(
      c,
      organizationId,
      ["calendars"],
      audienceOf(created.row)
    )
    return c.json({
      calendar: toDto(created.row, viewer, false, created.sharedCount),
    })
  })

  .patch("/:id", jsonBody(updateBody), async (c) => {
    const { organizationId } = c.var.space
    const viewer = await loadViewer(c)
    const body = c.req.valid("json")
    const db = getDb()

    const current = await findVisibleCalendar(
      db,
      organizationId,
      c.req.param("id"),
      viewer
    )
    if (current.kind === "holidays" || !canEditCalendar(current, viewer)) {
      throw new ApiError(403, "FORBIDDEN", "You are not allowed to do this")
    }

    const row = await db.transaction(async (tx) => {
      // Locked and re-read so the audit diff is against the row as it is now,
      // not as it was before a concurrent rename.
      const [before] = await tx
        .select(calendarColumns)
        .from(calendars)
        .where(eq(calendars.id, current.id))
        .for("update")
      if (!before) throw new ApiError(404, "NOT_FOUND", "Calendar not found")

      const [updated] = await tx
        .update(calendars)
        .set({
          ...(body.name === undefined ? {} : { name: body.name }),
          ...(body.color === undefined ? {} : { color: body.color }),
        })
        .where(eq(calendars.id, current.id))
        .returning(calendarColumns)
      if (!updated) throw new ApiError(404, "NOT_FOUND", "Calendar not found")

      const changes: AuditChange[] = []
      if (updated.name !== before.name) {
        changes.push({ field: "name", from: before.name, to: updated.name })
      }
      if (updated.color !== before.color) {
        changes.push({ field: "color", from: before.color, to: updated.color })
      }
      if (changes.length > 0) {
        await recordCalendarAudit(tx, c, {
          action: "calendar.update",
          organizationId,
          calendar: updated,
          extra: { changes },
          snapshot: snapshotDelta(before, updated),
        })
      }
      return updated
    })

    const [preference] = await db
      .select({ hidden: calendarPreferences.hidden })
      .from(calendarPreferences)
      .where(
        and(
          eq(calendarPreferences.calendarId, row.id),
          eq(calendarPreferences.userId, viewer.userId)
        )
      )
    void publishFromRequest(c, organizationId, ["calendars"], audienceOf(row))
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
    const viewer = await loadViewer(c)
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
    // Personal: only the person's own tabs and devices need to hear it.
    void publishFromRequest(
      c,
      c.var.space.organizationId,
      ["calendars"],
      "actor"
    )
    return c.json({ ok: true })
  })

  .put("/visibility", jsonBody(visibilityBody), async (c) => {
    const { organizationId } = c.var.space
    const viewer = await loadViewer(c)
    const { onlyId } = c.req.valid("json")
    const db = getDb()

    const visible = await db
      .select({ id: calendars.id })
      .from(calendars)
      .where(visibleTo(organizationId, viewer))
    // Checked against the same read the write uses: a calendar deleted (or
    // made invisible) in between must not leave every other one hidden.
    if (onlyId !== null && !visible.some((row) => row.id === onlyId)) {
      throw new ApiError(404, "NOT_FOUND", "Calendar not found")
    }

    // One statement: the whole change lands together or not at all.
    if (visible.length > 0) {
      await db
        .insert(calendarPreferences)
        .values(
          visible.map((row) => ({
            calendarId: row.id,
            userId: viewer.userId,
            hidden: onlyId !== null && row.id !== onlyId,
          }))
        )
        .onConflictDoUpdate({
          target: [calendarPreferences.calendarId, calendarPreferences.userId],
          set: { hidden: sql`excluded.hidden` },
        })
    }
    // Personal: only the person's own tabs and devices need to hear it.
    void publishFromRequest(c, organizationId, ["calendars"], "actor")
    return c.json({ ok: true })
  })

  .delete("/:id", async (c) => {
    const { organizationId } = c.var.space
    const viewer = await loadViewer(c)

    const deleted = await getDb().transaction(async (tx) => {
      const calendar = await findVisibleCalendar(
        tx,
        organizationId,
        c.req.param("id"),
        viewer
      )
      if (calendar.kind === "holidays") {
        throw new ApiError(403, "FORBIDDEN", "You are not allowed to do this")
      }
      if (calendar.visibility === "space") {
        // Lock every shared calendar of the space: two concurrent deletes
        // queue here, so the second sees the first and cannot empty the set.
        const shared = await tx
          .select({ id: calendars.id })
          .from(calendars)
          .where(
            and(
              eq(calendars.organizationId, organizationId),
              eq(calendars.visibility, "space"),
              eq(calendars.kind, "standard")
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
      // Read before the cascade takes them away: the events (overrides of a
      // series included) and what each restricted role reached here.
      const [removed, [removedCount]] = await Promise.all([
        tx
          .select(eventColumns)
          .from(events)
          .where(eq(events.calendarId, calendar.id))
          .orderBy(asc(events.startsAt), asc(events.id))
          .limit(MAXIMUM_SNAPSHOT_EVENTS),
        tx
          .select({ count: sql<number>`count(*)::int` })
          .from(events)
          .where(eq(events.calendarId, calendar.id)),
      ])
      const eventCount = removedCount?.count ?? removed.length
      const access = await tx
        .select({
          roleId: roleCalendarAccess.roleId,
          level: roleCalendarAccess.level,
        })
        .from(roleCalendarAccess)
        .where(eq(roleCalendarAccess.calendarId, calendar.id))
      await tx.delete(calendars).where(eq(calendars.id, calendar.id))
      await recordCalendarAudit(tx, c, {
        action: "calendar.delete",
        organizationId,
        calendar,
        extra: { count: eventCount },
        snapshot: {
          before: {
            ...snapshotOf(calendar),
            ...(access.length > 0 && { access }),
            ...eventsSnapshot(removed, eventCount),
          },
        },
      })
      return calendar
    })

    // Its events go with it.
    void publishFromRequest(
      c,
      organizationId,
      ["calendars", "events"],
      audienceOf(deleted)
    )
    return c.json({ ok: true })
  })
