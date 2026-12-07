import type { AuditChange } from "../audit/shared"
import { capLevel } from "../calendar/member-access"
import type { CalendarColor } from "../calendar/shared"
import {
  PERMISSION_RESOURCES,
  type MemberAccess,
  type MemberCalendarAccess,
} from "./shared"

/** A shared calendar as the audit log names it. */
export type AuditedCalendar = {
  id: string
  name: string
  color: CalendarColor
  kind: string
}

/**
 * A member's access with what it takes to recreate it: permissions (catalog
 * order, actions sorted) and the calendar reach (levels sorted by calendar).
 * Two reads of one access compare equal, so `snapshotDelta` only keeps what
 * actually changed.
 */
export function accessSnapshot(access: MemberAccess) {
  const permissions: Record<string, string[]> = {}
  for (const resource of PERMISSION_RESOURCES) {
    const actions = access.permissions[resource] ?? []
    if (actions.length > 0) {
      permissions[resource] = actions.toSorted((a, b) => a.localeCompare(b))
    }
  }
  const { restricted, levels } = access.calendarAccess
  return {
    permissions,
    calendarsRestricted: restricted,
    calendarAccess: restricted
      ? Object.fromEntries(
          Object.entries(levels).toSorted(([a], [b]) => a.localeCompare(b))
        )
      : {},
  }
}

/**
 * What a save changed in calendar access, as the audit log lists it: only the
 * calendars whose level moved (unrestricted reads as full access). Null when
 * nothing did.
 */
export function calendarAccessChange(
  shared: readonly AuditedCalendar[],
  before: MemberCalendarAccess,
  after: MemberCalendarAccess
): AuditChange | null {
  const levelOf = (access: MemberCalendarAccess, calendar: AuditedCalendar) =>
    access.restricted
      ? (access.levels[calendar.id] ?? "hidden")
      : capLevel(calendar.kind, "write")

  const moved = shared.flatMap((calendar) => {
    const from = levelOf(before, calendar)
    const to = levelOf(after, calendar)
    return from === to
      ? []
      : [
          {
            calendar: {
              id: calendar.id,
              name: calendar.name,
              color: calendar.color,
            },
            from,
            to,
          },
        ]
  })
  if (before.restricted === after.restricted && moved.length === 0) return null
  return {
    field: "calendarAccess",
    from: before.restricted ? "restricted" : "all",
    to: after.restricted ? "restricted" : "all",
    calendars: moved,
  }
}

/**
 * The shared calendars an access entry names: every grant of the accesses
 * given (the snapshot holds all of them), so the entry reads only for someone
 * who reaches every one of those calendars, like any other calendar entry.
 */
export function accessCalendars(...accesses: MemberCalendarAccess[]) {
  const ids = new Set<string>()
  for (const access of accesses) {
    if (!access.restricted) continue
    for (const id of Object.keys(access.levels)) ids.add(id)
  }
  return [...ids].map((id) => ({ id, visibility: "space", ownerId: null }))
}
