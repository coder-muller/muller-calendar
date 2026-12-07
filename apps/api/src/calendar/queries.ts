import { and, eq, or } from "drizzle-orm"

import { calendars } from "../db/schema"
import { ApiError } from "../http/errors"
import type { SpaceContext, SpaceEnv } from "../spaces/context"
import { anyOf, type Executor } from "../spaces/db"
import { canSeeCalendar, type Viewer } from "./access"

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
 * The caller as the access rules see them: their permissions and the shared
 * calendars they reach, both resolved once by the space middleware.
 */
export function viewerOf(c: { var: SpaceEnv["Variables"] }): Viewer {
  const space: SpaceContext = c.var.space
  return {
    userId: c.var.user.id,
    permissions: space.permissions,
    access: space.calendarAccess,
  }
}

/**
 * Rows the viewer may see: their own private ones plus the shared ones they
 * reach (all of them unless their access is restricted).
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
        // One array parameter keeps the statement text the same whatever is
        // granted; nothing granted matches nothing.
        anyOf(calendars.id, granted)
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
