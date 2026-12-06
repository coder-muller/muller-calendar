import { and, eq } from "drizzle-orm"

import { snapshotOf } from "../audit/record"
import type { RoleCalendarData } from "../calendar/role-access"
import { getDb } from "../db"
import { organizationRoles, organizations } from "../db/schema"
import { displayRoleLabel, type Executor } from "./db"
import { parseStoredPermissions, roleParts } from "./permissions"
import { roleLabelFor } from "./queries"
import { OWNER_ROLE, type RolePermissions } from "./shared"

export type StoredRole = {
  id: string
  key: string
  label: string
  permissions: RolePermissions
}

/**
 * The roles of a space by key, plus what the space calls its owner role. The
 * owner itself is not stored as a role.
 */
export type RoleSet = ReadonlyMap<string, StoredRole> & {
  readonly ownerLabel: string
}

async function selectOwnerLabel(executor: Executor, organizationId: string) {
  const [row] = await executor
    .select({ label: organizations.ownerRoleLabel })
    .from(organizations)
    .where(eq(organizations.id, organizationId))
    .limit(1)
  return displayRoleLabel(OWNER_ROLE, null, row?.label)
}

/** Every custom role of a space, by key, with the space's owner label. */
export async function loadRoles(
  executor: Executor,
  organizationId: string
): Promise<Map<string, StoredRole> & { ownerLabel: string }> {
  const [rows, ownerLabel] = await Promise.all([
    executor
      .select()
      .from(organizationRoles)
      .where(eq(organizationRoles.organizationId, organizationId)),
    selectOwnerLabel(executor, organizationId),
  ])

  return Object.assign(
    new Map(
      rows.map((row) => [
        row.role,
        {
          id: row.id,
          key: row.role,
          label: displayRoleLabel(row.role, row.label),
          permissions: parseStoredPermissions(row.permission),
        },
      ])
    ),
    { ownerLabel }
  )
}

/** Label for an invitation email; falls back to the key for a removed role. */
export async function loadRoleLabel(
  organizationId: string,
  role: string | null
): Promise<string> {
  const key = role ? (roleParts(role)[0] ?? "") : ""
  if (key === OWNER_ROLE) return selectOwnerLabel(getDb(), organizationId)

  const [row] = await getDb()
    .select({ label: organizationRoles.label })
    .from(organizationRoles)
    .where(
      and(
        eq(organizationRoles.organizationId, organizationId),
        eq(organizationRoles.role, key)
      )
    )
    .limit(1)

  return displayRoleLabel(key, row?.label)
}

/** A stored `role` value as the audit log keeps it: the key and what people read. */
export function roleRefOf(role: string | null, roles: RoleSet) {
  return { key: role ?? "", label: roleLabelFor(role, roles) }
}

/**
 * A role with what it takes to recreate it, for the audit snapshots: its key,
 * label, permissions and, when restricted, the level on each shared calendar.
 * Permissions and calendars are sorted so two reads of one role compare equal.
 */
export function roleSnapshot(
  role: StoredRole,
  data: {
    restricted: boolean
    levels: ReadonlyMap<string, string> | undefined
  }
) {
  const permissions: Record<string, string[]> = {}
  const entries = Object.entries(role.permissions).toSorted(([a], [b]) =>
    a.localeCompare(b)
  )
  for (const [resource, actions] of entries) {
    if (actions.length > 0)
      permissions[resource] = actions.toSorted((a, b) => a.localeCompare(b))
  }
  const calendarAccess = Object.fromEntries(
    [...(data.levels ?? [])].toSorted(([a], [b]) => a.localeCompare(b))
  )
  return snapshotOf({
    id: role.id,
    key: role.key,
    label: role.label,
    permissions,
    restricted: data.restricted || null,
    calendarAccess:
      data.restricted && Object.keys(calendarAccess).length > 0
        ? calendarAccess
        : null,
  })
}

/** A role's snapshot read from the loaded restrictions and grants. */
export function roleSnapshotFrom(role: StoredRole, data: RoleCalendarData) {
  return roleSnapshot(role, {
    restricted: data.restrictedRoleIds.has(role.id),
    levels: data.grants.get(role.id),
  })
}

/** Permissions as "resource.action" entries, the way the audit log lists them. */
export function permissionEntries(permissions: RolePermissions) {
  return Object.entries(permissions).flatMap(([resource, actions]) =>
    actions.map((action) => `${resource}.${action}`)
  )
}
