import { and, eq, inArray, or, sql } from "drizzle-orm"

import { calendars } from "../db/schema"
import { ApiError } from "../http/errors"
import type { SpaceContext, SpaceEnv } from "../spaces/context"
import type { Executor } from "../spaces/db"
import { getDb } from "../db"
import { canSeeCalendar, type Viewer } from "./access"
import { loadCalendarAccess } from "./role-access"

/** What a calendar row needs for access checks and responses. */
export const calendarColumns = {
  id: calendars.id,
  name: calendars.name,
  color: calendars.color,
  visibility: calendars.visibility,
  kind: calendars.kind,
  holidayCategories: calendars.holidayCategories,
  ownerId: calendars.ownerId,
  createdBy: calendars.createdBy,
}

/**
 * Who hears about a change to a calendar (or its events): nobody but the
 * owner may even learn that a private one changed.
 */
export function audienceOf(...calendarsTouched: { visibility: string }[]) {
  // A change touching a shared calendar (a move into or out of one) changed
  // what the whole space sees.
  return calendarsTouched.every((row) => row.visibility === "private")
    ? ("actor" as const)
    : ("space" as const)
}

/**
 * The caller as the access rules see them. Loads their roles' calendar
 * access (a query or two), so only the calendar, event and holiday routes
 * call it, never the global space middleware.
 */
export async function loadViewer(
  c: { var: SpaceEnv["Variables"] },
  executor: Executor = getDb()
): Promise<Viewer> {
  const space: SpaceContext = c.var.space
  return {
    userId: c.var.user.id,
    permissions: space.permissions,
    access: await loadCalendarAccess(executor, space),
  }
}

/**
 * Rows the viewer may see: their own private ones plus the shared ones their
 * roles reach (all of them unless the roles are restricted).
 */
export function visibleTo(
  organizationId: string,
  viewer: Pick<Viewer, "userId" | "access">
) {
  const own = eq(calendars.ownerId, viewer.userId)
  const { access } = viewer
  if (access.full) {
    return and(
      eq(calendars.organizationId, organizationId),
      or(eq(calendars.visibility, "space"), own)
    )
  }
  const granted = [...access.levels.keys()]
  return and(
    eq(calendars.organizationId, organizationId),
    or(
      own,
      and(
        eq(calendars.visibility, "space"),
        // `in ()` is invalid SQL: nothing granted means nothing shared.
        granted.length > 0 ? inArray(calendars.id, granted) : sql`false`
      )
    )
  )
}

/**
 * One calendar of the space, or 404. Someone else's private calendar answers
 * the same 404 as a missing one, so its existence never leaks.
 */
export async function findVisibleCalendar(
  executor: Executor,
  organizationId: string,
  calendarId: string,
  viewer: Viewer
) {
  const [row] = await executor
    .select(calendarColumns)
    .from(calendars)
    .where(
      and(
        eq(calendars.organizationId, organizationId),
        eq(calendars.id, calendarId)
      )
    )
    .limit(1)
  if (!row || !canSeeCalendar(row, viewer)) {
    throw new ApiError(404, "NOT_FOUND", "Calendar not found")
  }
  return row
}
