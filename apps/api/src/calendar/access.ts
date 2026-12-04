import { canGrant, type RolePermissions } from "../spaces/shared"
import {
  levelCovers,
  levelOn,
  capLevel,
  type CalendarAccess,
} from "./role-access"
import type { CalendarAccessLevel, CalendarVisibility } from "./shared"

export type CalendarRow = {
  id: string
  visibility: string
  ownerId: string | null
  createdBy: string | null
  /** Absent reads as a standard calendar. */
  kind?: string
}

export type Viewer = {
  userId: string
  permissions: RolePermissions
  /** Which shared calendars the viewer's roles reach. */
  access: CalendarAccess
}

function isPrivate(calendar: Pick<CalendarRow, "visibility">) {
  return calendar.visibility === ("private" satisfies CalendarVisibility)
}

/**
 * What the viewer may do in a calendar, or null when it is not theirs to see:
 * a private one is write-only for its owner; a shared one follows their
 * roles' access, and the generated holidays calendar never goes past "read".
 */
export function calendarLevel(
  calendar: CalendarRow,
  viewer: Viewer
): CalendarAccessLevel | null {
  if (isPrivate(calendar)) {
    return calendar.ownerId === viewer.userId ? "write" : null
  }
  const level = levelOn(viewer.access, calendar.id)
  return level ? capLevel(calendar.kind ?? "standard", level) : null
}

/**
 * A private calendar (and what is in it) exists only for its owner, and a
 * shared one only for roles that reach it; for anyone else the routes answer
 * 404, as if it were not there.
 */
export function canSeeCalendar(calendar: CalendarRow, viewer: Viewer) {
  return calendarLevel(calendar, viewer) !== null
}

/** Adding, moving into, editing or deleting events needs "write" on it. */
function canWriteIn(calendar: CalendarRow, viewer: Viewer) {
  return levelCovers(calendarLevel(calendar, viewer) ?? undefined, "write")
}

/** Create an event in a calendar: write access (never the holidays one). */
export function canCreateEventIn(calendar: CalendarRow, viewer: Viewer) {
  return canWriteIn(calendar, viewer)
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
 * it); in a shared one the author, or whoever holds the event permission, and
 * only where the viewer has "write": a read-only calendar stays untouched,
 * even by the author.
 */
export function canEditEvent(
  calendar: CalendarRow,
  event: { createdBy: string | null },
  viewer: Viewer
) {
  if (!canWriteIn(calendar, viewer)) return false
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
  if (!canWriteIn(calendar, viewer)) return false
  if (isPrivate(calendar)) return true
  return (
    event.createdBy === viewer.userId ||
    canGrant(viewer.permissions, { event: ["delete"] })
  )
}
