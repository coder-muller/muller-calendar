import { and, eq } from "drizzle-orm"
import { Hono } from "hono"
import { z } from "zod"

import {
  actorOf,
  recordAudit,
  snapshotDelta,
  snapshotOf,
} from "../audit/record"
import { getDb } from "../db"
import { calendars } from "../db/schema"
import { ApiError } from "../http/errors"
import { jsonBody } from "../http/validate"
import { publishFromRequest } from "../realtime/publish"
import { requirePermission, type SpaceEnv } from "../spaces/context"
import type { Viewer } from "./access"
import { loadViewer, visibleTo } from "./queries"
import {
  DEFAULT_HOLIDAY_CATEGORIES,
  HOLIDAY_CATEGORIES,
  HOLIDAYS_CALENDAR_COLOR,
  HOLIDAYS_CALENDAR_NAME,
  isHolidayCategory,
  type HolidayCategory,
} from "./holidays"

const holidaysBody = z
  .object({
    enabled: z.boolean(),
    categories: z
      .array(z.enum(HOLIDAY_CATEGORIES))
      .max(HOLIDAY_CATEGORIES.length),
  })
  .transform((value) => ({
    enabled: value.enabled,
    // Deduplicated, in the catalog's order.
    categories: HOLIDAY_CATEGORIES.filter((category) =>
      value.categories.includes(category)
    ),
  }))
  .refine((value) => !value.enabled || value.categories.length > 0, {
    message: "Pick at least one category",
    path: ["categories"],
  })

/**
 * The holidays settings as `viewer` sees them: a holidays calendar their
 * roles do not reach reads as not enabled, so it never leaks.
 */
async function readState(organizationId: string, viewer: Viewer) {
  const [row] = await getDb()
    .select({ holidayCategories: calendars.holidayCategories })
    .from(calendars)
    .where(
      and(visibleTo(organizationId, viewer), eq(calendars.kind, "holidays"))
    )
    .limit(1)
  if (!row?.holidayCategories) {
    return {
      enabled: false,
      categories: [...DEFAULT_HOLIDAY_CATEGORIES] as HolidayCategory[],
    }
  }
  return {
    enabled: true,
    categories: row.holidayCategories.filter(isHolidayCategory),
  }
}

/** The "Feriados no Brasil" calendar of a space, managed from its settings. */
export const holidaysRoutes = new Hono<SpaceEnv>()
  .get("/", async (c) =>
    c.json(await readState(c.var.space.organizationId, await loadViewer(c)))
  )

  .put("/", jsonBody(holidaysBody), async (c) => {
    const { organizationId } = c.var.space
    // Same bar as the space's general settings.
    requirePermission(c.var.space, { organization: ["update"] })
    const body = c.req.valid("json")
    const db = getDb()

    // Turning off, or changing, a calendar the caller's roles cannot see
    // would act on something that does not exist for them.
    const viewer = await loadViewer(c)
    await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({
          id: calendars.id,
          name: calendars.name,
          visibility: calendars.visibility,
          ownerId: calendars.ownerId,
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
      if (existing) {
        const [seen] = await tx
          .select({ id: calendars.id })
          .from(calendars)
          .where(
            and(
              visibleTo(organizationId, viewer),
              eq(calendars.id, existing.id)
            )
          )
        if (!seen) throw new ApiError(404, "NOT_FOUND", "Calendar not found")
      }

      let target = existing
      let deleted: Record<string, unknown> | null = null
      let created: Record<string, unknown> | null = null
      if (!body.enabled) {
        const [removed] = await tx
          .delete(calendars)
          .where(
            and(
              eq(calendars.organizationId, organizationId),
              eq(calendars.kind, "holidays")
            )
          )
          .returning()
        deleted = removed ?? null
      } else {
        // The unique index makes concurrent enables converge on one row.
        const [written] = await tx
          .insert(calendars)
          .values({
            id: crypto.randomUUID(),
            organizationId,
            name: HOLIDAYS_CALENDAR_NAME,
            color: HOLIDAYS_CALENDAR_COLOR,
            visibility: "space",
            kind: "holidays",
            holidayCategories: body.categories,
            createdBy: c.var.user.id,
          })
          .onConflictDoUpdate({
            target: calendars.organizationId,
            targetWhere: eq(calendars.kind, "holidays"),
            set: { holidayCategories: body.categories },
          })
          .returning()
        target = written
        if (!existing && written) created = written
      }

      const from = {
        enabled: existing !== undefined,
        categories: existing
          ? (existing.holidayCategories ?? []).filter(isHolidayCategory)
          : [...DEFAULT_HOLIDAY_CATEGORIES],
      }
      const to = { enabled: body.enabled, categories: body.categories }
      const unchanged =
        from.enabled === to.enabled &&
        (!to.enabled ||
          (from.categories.length === to.categories.length &&
            to.categories.every((category) =>
              from.categories.includes(category)
            )))
      if (unchanged || !target) return
      await recordAudit(tx, {
        organizationId,
        actor: actorOf(c),
        action: "holidays.update",
        target: { id: target.id, label: target.name },
        calendars: [target],
        details: { changes: [{ field: "holidays", from, to }] },
        // Off or on from off, the whole calendar row; otherwise the delta.
        snapshot: deleted
          ? { before: snapshotOf(deleted) }
          : created
            ? { after: snapshotOf(created) }
            : snapshotDelta(from, to),
      })
    })

    void publishFromRequest(c, organizationId, ["calendars", "events"], "space")
    return c.json(await readState(organizationId, viewer))
  })
