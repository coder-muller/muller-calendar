import { and, asc, eq, ne, sql } from "drizzle-orm"
import { Hono } from "hono"
import { z } from "zod"

import {
  actorOf,
  calendarRef,
  recordAudit,
  snapshotDelta,
  snapshotOf,
} from "../audit/record"
import type { AuditAction, AuditChange, AuditRef } from "../audit/shared"
import { getDb } from "../db"
import { calendars, eventTemplates, organizations } from "../db/schema"
import { ApiError } from "../http/errors"
import { jsonBody } from "../http/validate"
import { publishFromRequest } from "../realtime/publish"
import { requirePermission, type SpaceEnv } from "../spaces/context"
import type { Executor } from "../spaces/db"
import {
  canBeTemplateCalendar,
  MAXIMUM_TEMPLATES,
  TEMPLATE_DESCRIPTION_MAX,
  TEMPLATE_NAME_MAX,
  TEMPLATE_NAME_MIN,
  TEMPLATE_TITLE_MAX,
} from "./templates-shared"

const nameField = z
  .string()
  .trim()
  .min(TEMPLATE_NAME_MIN)
  .max(TEMPLATE_NAME_MAX)
const titleField = z.string().trim().min(1).max(TEMPLATE_TITLE_MAX)
const descriptionField = z.string().trim().max(TEMPLATE_DESCRIPTION_MAX)
const calendarField = z.string().min(1).max(100).nullable()

const createBody = z.object({
  name: nameField,
  title: titleField,
  description: descriptionField.default(""),
  calendarId: calendarField.default(null),
})

const updateBody = z
  .object({
    name: nameField.optional(),
    title: titleField.optional(),
    description: descriptionField.optional(),
    calendarId: calendarField.optional(),
  })
  .refine((value) => Object.values(value).some((item) => item !== undefined), {
    message: "Nothing to update",
  })

const templateColumns = {
  id: eventTemplates.id,
  name: eventTemplates.name,
  title: eventTemplates.title,
  description: eventTemplates.description,
  calendarId: eventTemplates.calendarId,
  useCount: eventTemplates.useCount,
  lastUsedAt: eventTemplates.lastUsedAt,
  updatedAt: eventTemplates.updatedAt,
}

type TemplateRow = {
  id: string
  name: string
  title: string
  description: string
  calendarId: string | null
  useCount: number
  lastUsedAt: Date | null
  updatedAt: Date
}

function toDto(row: TemplateRow) {
  return {
    id: row.id,
    name: row.name,
    title: row.title,
    description: row.description,
    calendarId: row.calendarId,
    useCount: row.useCount,
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
  }
}

/** Serializes template writes in one space (the org row is the mutex). */
async function lockSpace(tx: Executor, organizationId: string) {
  await tx
    .select({ id: organizations.id })
    .from(organizations)
    .where(eq(organizations.id, organizationId))
    .for("update")
}

/** What an audit entry needs to know about a calendar: its name and its reach. */
export type TemplateCalendar = {
  id: string
  name: string
  color: string
  visibility: string
  ownerId: string | null
}

/** The calendars (nulls skipped, duplicates dropped) an entry is scoped to. */
export function templateAuditCalendars(
  ...rows: (TemplateCalendar | null | undefined)[]
): TemplateCalendar[] {
  const byId = new Map<string, TemplateCalendar>()
  for (const calendar of rows) {
    if (calendar) byId.set(calendar.id, calendar)
  }
  return [...byId.values()]
}

/** The calendar a template points to, or 400 unless it is shared and regular. */
async function requireTemplateCalendar(
  tx: Executor,
  organizationId: string,
  calendarId: string
): Promise<TemplateCalendar> {
  const [calendar] = await tx
    .select({
      id: calendars.id,
      name: calendars.name,
      color: calendars.color,
      visibility: calendars.visibility,
      ownerId: calendars.ownerId,
      kind: calendars.kind,
    })
    .from(calendars)
    .where(
      and(
        eq(calendars.id, calendarId),
        eq(calendars.organizationId, organizationId)
      )
    )
  if (!calendar || !canBeTemplateCalendar(calendar)) {
    throw new ApiError(
      400,
      "TEMPLATE_CALENDAR_INVALID",
      "A template needs a shared calendar of the space"
    )
  }
  return calendar
}

/**
 * Postgres' foreign key violation (23503) on a template write: the calendar
 * was deleted after `requireTemplateCalendar` looked at it. drizzle wraps the
 * driver error, so the code sits on `cause`.
 */
async function orCalendarGone<T>(write: PromiseLike<T>): Promise<T> {
  try {
    return await write
  } catch (error) {
    const cause: unknown = error instanceof Error ? error.cause : null
    if (
      cause &&
      typeof cause === "object" &&
      "code" in cause &&
      cause.code === "23503"
    ) {
      throw new ApiError(
        400,
        "TEMPLATE_CALENDAR_INVALID",
        "A template needs a shared calendar of the space"
      )
    }
    throw error
  }
}

/** Names compare case-insensitively, the way the unique index does. */
async function requireFreeName(
  tx: Executor,
  organizationId: string,
  name: string,
  exceptId?: string
) {
  const [taken] = await tx
    .select({ id: eventTemplates.id })
    .from(eventTemplates)
    .where(
      and(
        eq(eventTemplates.organizationId, organizationId),
        sql`lower(${eventTemplates.name}) = lower(${name})`,
        exceptId ? ne(eventTemplates.id, exceptId) : undefined
      )
    )
    .limit(1)
  if (taken) {
    throw new ApiError(
      409,
      "TEMPLATE_NAME_TAKEN",
      "A template with this name already exists"
    )
  }
}

/** The audited fields of a template; counters are not part of its history. */
function auditable(row: TemplateRow & { organizationId?: string }) {
  return {
    id: row.id,
    name: row.name,
    title: row.title,
    description: row.description,
    calendarId: row.calendarId,
  }
}

function recordTemplateAudit(
  tx: Executor,
  c: Parameters<typeof actorOf>[0],
  input: {
    action: Extract<AuditAction, `template.${string}`>
    organizationId: string
    template: { id: string; name: string }
    /** Every calendar the entry names: they decide who may read it. */
    calendars: TemplateCalendar[]
    changes?: AuditChange[]
    snapshot: Parameters<typeof recordAudit>[1]["snapshot"]
  }
) {
  return recordAudit(tx, {
    organizationId: input.organizationId,
    actor: actorOf(c),
    action: input.action,
    target: { id: input.template.id, label: input.template.name },
    calendars: input.calendars,
    details: input.changes ? { changes: input.changes } : {},
    snapshot: input.snapshot,
  })
}

export const templatesRoutes = new Hono<SpaceEnv>()
  // Everyone in the space reads and uses templates.
  .get("/", async (c) => {
    const rows = await getDb()
      .select(templateColumns)
      .from(eventTemplates)
      .where(eq(eventTemplates.organizationId, c.var.space.organizationId))
      .orderBy(asc(sql`lower(${eventTemplates.name})`), asc(eventTemplates.id))
    return c.json({ templates: rows.map(toDto) })
  })

  .post("/", jsonBody(createBody), async (c) => {
    requirePermission(c.var.space, { template: ["create"] })
    const { organizationId } = c.var.space
    const body = c.req.valid("json")

    const row = await getDb().transaction(async (tx) => {
      await lockSpace(tx, organizationId)
      const [total] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(eventTemplates)
        .where(eq(eventTemplates.organizationId, organizationId))
      if ((total?.count ?? 0) >= MAXIMUM_TEMPLATES) {
        throw new ApiError(409, "TEMPLATE_LIMIT", "Template limit reached")
      }
      await requireFreeName(tx, organizationId, body.name)
      const calendar = body.calendarId
        ? await requireTemplateCalendar(tx, organizationId, body.calendarId)
        : null

      const [created] = await orCalendarGone(
        tx
          .insert(eventTemplates)
          .values({
            id: crypto.randomUUID(),
            organizationId,
            name: body.name,
            title: body.title,
            description: body.description,
            calendarId: body.calendarId,
            createdBy: c.var.user.id,
            updatedBy: c.var.user.id,
          })
          .returning(templateColumns)
      )
      if (!created) throw new Error("Template was not created")
      await recordTemplateAudit(tx, c, {
        action: "template.create",
        organizationId,
        template: created,
        calendars: templateAuditCalendars(calendar),
        snapshot: { after: snapshotOf(auditable(created)) },
      })
      return created
    })

    void publishFromRequest(c, organizationId, ["templates"], "space")
    return c.json({ template: toDto(row) })
  })

  .patch("/:templateId", jsonBody(updateBody), async (c) => {
    requirePermission(c.var.space, { template: ["update"] })
    const { organizationId } = c.var.space
    const body = c.req.valid("json")
    const templateId = c.req.param("templateId")

    const row = await getDb().transaction(async (tx) => {
      await lockSpace(tx, organizationId)
      const [current] = await tx
        .select({
          ...templateColumns,
          calendar: {
            id: calendars.id,
            name: calendars.name,
            color: calendars.color,
            visibility: calendars.visibility,
            ownerId: calendars.ownerId,
          },
        })
        .from(eventTemplates)
        .leftJoin(calendars, eq(calendars.id, eventTemplates.calendarId))
        .where(
          and(
            eq(eventTemplates.id, templateId),
            eq(eventTemplates.organizationId, organizationId)
          )
        )
        .for("update", { of: eventTemplates })
      if (!current) throw new ApiError(404, "NOT_FOUND", "Template not found")
      const { calendar: previousCalendar, ...before } = current

      if (body.name !== undefined && body.name !== before.name) {
        await requireFreeName(tx, organizationId, body.name, before.id)
      }
      // Only a calendar that is being changed has to qualify: a template may
      // keep pointing at one that was fine when it was saved.
      const calendarChanged =
        body.calendarId !== undefined && body.calendarId !== before.calendarId
      const nextCalendar =
        calendarChanged && body.calendarId
          ? await requireTemplateCalendar(tx, organizationId, body.calendarId)
          : null

      const [updated] = await orCalendarGone(
        tx
          .update(eventTemplates)
          .set({
            ...(body.name === undefined ? {} : { name: body.name }),
            ...(body.title === undefined ? {} : { title: body.title }),
            ...(body.description === undefined
              ? {}
              : { description: body.description }),
            ...(body.calendarId === undefined
              ? {}
              : { calendarId: body.calendarId }),
            updatedBy: c.var.user.id,
          })
          .where(eq(eventTemplates.id, before.id))
          .returning(templateColumns)
      )
      if (!updated) throw new ApiError(404, "NOT_FOUND", "Template not found")

      const changes: AuditChange[] = []
      if (updated.name !== before.name) {
        changes.push({ field: "name", from: before.name, to: updated.name })
      }
      if (updated.title !== before.title) {
        changes.push({ field: "title", from: before.title, to: updated.title })
      }
      if (updated.description !== before.description) {
        changes.push({ field: "description" })
      }
      if (updated.calendarId !== before.calendarId) {
        // Both ends were already loaded, so no lookup is needed here.
        const refs = new Map<string, AuditRef>()
        for (const found of templateAuditCalendars(
          previousCalendar,
          nextCalendar
        )) {
          refs.set(found.id, calendarRef(found))
        }
        const refOf = (id: string | null): AuditRef | null =>
          id === null ? null : (refs.get(id) ?? { id, name: "" })
        changes.push({
          field: "calendar",
          from: refOf(before.calendarId),
          to: refOf(updated.calendarId),
        })
      }
      if (changes.length > 0) {
        await recordTemplateAudit(tx, c, {
          action: "template.update",
          organizationId,
          template: updated,
          // Both ends of a move: the entry names the old and the new calendar.
          calendars: templateAuditCalendars(previousCalendar, nextCalendar),
          changes,
          snapshot: snapshotDelta(auditable(before), auditable(updated)),
        })
      }
      return updated
    })

    void publishFromRequest(c, organizationId, ["templates"], "space")
    return c.json({ template: toDto(row) })
  })

  .delete("/:templateId", async (c) => {
    requirePermission(c.var.space, { template: ["delete"] })
    const { organizationId } = c.var.space

    await getDb().transaction(async (tx) => {
      const [removed] = await tx
        .delete(eventTemplates)
        .where(
          and(
            eq(eventTemplates.id, c.req.param("templateId")),
            eq(eventTemplates.organizationId, organizationId)
          )
        )
        .returning(templateColumns)
      if (!removed) throw new ApiError(404, "NOT_FOUND", "Template not found")
      const [removedCalendar] = removed.calendarId
        ? await tx
            .select({
              id: calendars.id,
              name: calendars.name,
              color: calendars.color,
              visibility: calendars.visibility,
              ownerId: calendars.ownerId,
            })
            .from(calendars)
            .where(eq(calendars.id, removed.calendarId))
        : []
      await recordTemplateAudit(tx, c, {
        action: "template.delete",
        organizationId,
        template: removed,
        calendars: templateAuditCalendars(removedCalendar),
        snapshot: { before: snapshotOf(auditable(removed)) },
      })
    })

    void publishFromRequest(c, organizationId, ["templates"], "space")
    return c.json({ ok: true })
  })
