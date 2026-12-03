import { canGrant, type RolePermissions } from "../spaces/shared"
import type { CalendarVisibility } from "./shared"

export type CalendarRow = {
  id: string
  visibility: string
  ownerId: string | null
  createdBy: string | null
}

export type Viewer = { userId: string; permissions: RolePermissions }

function isPrivate(calendar: Pick<CalendarRow, "visibility">) {
  return calendar.visibility === ("private" satisfies CalendarVisibility)
}

/**
 * A private calendar (and what is in it) exists only for its owner; for
 * anyone else the routes answer 404, as if it were not there.
 */
export function canSeeCalendar(calendar: CalendarRow, viewer: Viewer) {
  return !isPrivate(calendar) || calendar.ownerId === viewer.userId
}

/** Anyone may add to a calendar they can see. */
export function canCreateCalendar(
  visibility: CalendarVisibility,
  viewer: Viewer
) {
  return (
    visibility === "private" ||
    canGrant(viewer.permissions, { calendar: ["create"] })
  )
}

/** Rename/recolor. Call after `canSeeCalendar`. */
export function canEditCalendar(calendar: CalendarRow, viewer: Viewer) {
  return (
    isPrivate(calendar) ||
    canGrant(viewer.permissions, { calendar: ["update"] })
  )
}

/** Needs the permission for shared ones, and never the last shared one. */
export function canDeleteCalendar(
  calendar: CalendarRow,
  viewer: Viewer,
  isLastShared: boolean
) {
  if (isPrivate(calendar)) return true
  return !isLastShared && canGrant(viewer.permissions, { calendar: ["delete"] })
}

/**
 * Events in a private calendar belong to its owner (the only one who sees
 * it); in a shared one the author, or whoever holds the event permission.
 */
export function canEditEvent(
  calendar: CalendarRow,
  event: { createdBy: string | null },
  viewer: Viewer
) {
  if (isPrivate(calendar)) return true
  return (
    event.createdBy === viewer.userId ||
    canGrant(viewer.permissions, { event: ["update"] })
  )
}

export function canDeleteEvent(
  calendar: CalendarRow,
  event: { createdBy: string | null },
  viewer: Viewer
) {
  if (isPrivate(calendar)) return true
  return (
    event.createdBy === viewer.userId ||
    canGrant(viewer.permissions, { event: ["delete"] })
  )
}
