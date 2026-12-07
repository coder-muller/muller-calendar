import type { RoleCalendarData } from "../calendar/role-access"

/**
 * The shared calendars a role's snapshot names (its grants, when restricted),
 * as the audit log gates them. The snapshot holds every grant, so the entry
 * must read only for someone who reaches all of them, not just the ones whose
 * access changed. Pass the data from before and after a change.
 */
export function snapshotCalendars(
  roleId: string,
  ...datas: RoleCalendarData[]
) {
  const ids = new Set<string>()
  for (const data of datas) {
    if (!data.restrictedRoleIds.has(roleId)) continue
    for (const calendarId of data.grants.get(roleId)?.keys() ?? []) {
      ids.add(calendarId)
    }
  }
  return [...ids].map((id) => ({
    id,
    visibility: "space",
    ownerId: null,
  }))
}
