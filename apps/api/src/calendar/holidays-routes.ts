import { and, eq } from "drizzle-orm"
import { Hono } from "hono"
import { z } from "zod"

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
    const [existing] = await db
      .select({ id: calendars.id })
      .from(calendars)
      .where(
        and(
          eq(calendars.organizationId, organizationId),
          eq(calendars.kind, "holidays")
        )
      )
      .limit(1)
    if (existing) {
      const [seen] = await db
        .select({ id: calendars.id })
        .from(calendars)
        .where(
          and(visibleTo(organizationId, viewer), eq(calendars.id, existing.id))
        )
      if (!seen) throw new ApiError(404, "NOT_FOUND", "Calendar not found")
    }

    if (!body.enabled) {
      await db
        .delete(calendars)
        .where(
          and(
            eq(calendars.organizationId, organizationId),
            eq(calendars.kind, "holidays")
          )
        )
    } else {
      // The unique index makes concurrent enables converge on one row.
      await db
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
    }

    void publishFromRequest(c, organizationId, ["calendars", "events"], "space")
    return c.json(await readState(organizationId, viewer))
  })
