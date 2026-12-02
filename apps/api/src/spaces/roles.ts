import { and, eq } from "drizzle-orm"

import { getDb } from "../db"
import { organizationRoles } from "../db/schema"
import { displayRoleLabel, type Executor } from "./db"
import { parseStoredPermissions, roleParts } from "./permissions"
import { OWNER_ROLE, type RolePermissions } from "./shared"

export type StoredRole = {
  id: string
  key: string
  label: string
  permissions: RolePermissions
}

/** Every custom role of a space, by key. The owner is not stored. */
export async function loadRoles(
  executor: Executor,
  organizationId: string
): Promise<Map<string, StoredRole>> {
  const rows = await executor
    .select()
    .from(organizationRoles)
    .where(eq(organizationRoles.organizationId, organizationId))

  return new Map(
    rows.map((row) => [
      row.role,
      {
        id: row.id,
        key: row.role,
        label: displayRoleLabel(row.role, row.label),
        permissions: parseStoredPermissions(row.permission),
      },
    ])
  )
}

/** Label for an invitation email; falls back to the key for a removed role. */
export async function loadRoleLabel(
  organizationId: string,
  role: string | null
): Promise<string> {
  const key = role ? (roleParts(role)[0] ?? "") : ""
  if (key === OWNER_ROLE) return displayRoleLabel(OWNER_ROLE, null)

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
