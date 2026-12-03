import { and, eq } from "drizzle-orm"

import { calendars } from "../db/schema"
import type { Executor } from "../spaces/db"
import { DEFAULT_CALENDAR_COLOR, DEFAULT_CALENDAR_NAME } from "./shared"

/** Every space starts with one shared calendar, and always keeps one. */
export async function insertDefaultCalendar(
  executor: Executor,
  organizationId: string,
  createdBy?: string
) {
  await executor.insert(calendars).values({
    id: crypto.randomUUID(),
    organizationId,
    name: DEFAULT_CALENDAR_NAME,
    color: DEFAULT_CALENDAR_COLOR,
    visibility: "space",
    createdBy: createdBy ?? null,
  })
}

/**
 * A person who leaves a space takes their private calendars with them; the
 * events cascade. Nobody else could ever see them, so keeping them would only
 * leave unreachable data behind.
 */
export async function deletePrivateCalendars(
  executor: Executor,
  organizationId: string,
  userId: string
) {
  await executor
    .delete(calendars)
    .where(
      and(
        eq(calendars.organizationId, organizationId),
        eq(calendars.visibility, "private"),
        eq(calendars.ownerId, userId)
      )
    )
}
