import { and, eq, or } from "drizzle-orm"

import { calendars } from "../db/schema"
import { ApiError } from "../http/errors"
import type { Executor } from "../spaces/db"
import { canSeeCalendar, type Viewer } from "./access"

/** What a calendar row needs for access checks and responses. */
export const calendarColumns = {
  id: calendars.id,
  name: calendars.name,
  color: calendars.color,
  visibility: calendars.visibility,
  ownerId: calendars.ownerId,
  createdBy: calendars.createdBy,
}

/** Rows the viewer may see: every shared one plus their own private ones. */
export function visibleTo(organizationId: string, userId: string) {
  return and(
    eq(calendars.organizationId, organizationId),
    or(eq(calendars.visibility, "space"), eq(calendars.ownerId, userId))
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
