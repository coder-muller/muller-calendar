import {
  ALL_PERMISSIONS,
  OWNER_ROLE,
  PERMISSION_RESOURCES,
  statement,
  type RolePermissions,
} from "./shared"

/** better-auth lets a member hold several comma-separated roles. */
export function roleParts(role: string): string[] {
  return role
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
}

export function hasOwnerRole(role: string): boolean {
  return roleParts(role).includes(OWNER_ROLE)
}

/**
 * Keeps only resources and actions the catalog knows, so a stored role (or a
 * request body) can never carry something the access control would reject, and
 * a stale client can still save after the catalog changes.
 */
export function sanitizePermissions(input: unknown): RolePermissions {
  if (!input || typeof input !== "object") return {}

  const result: Record<string, string[]> = {}
  for (const resource of PERMISSION_RESOURCES) {
    const stored: unknown = Reflect.get(input, resource)
    if (!Array.isArray(stored)) continue

    const allowed = statement[resource].filter((action) =>
      stored.includes(action)
    )
    if (allowed.length > 0) result[resource] = [...allowed]
  }
  return result
}

/** `organization_roles.permission` holds the permissions as a JSON string. */
export function parseStoredPermissions(raw: string | null): RolePermissions {
  if (!raw) return {}
  try {
    return sanitizePermissions(JSON.parse(raw))
  } catch {
    return {}
  }
}

export function mergePermissions(list: RolePermissions[]): RolePermissions {
  const merged: Record<string, string[]> = {}
  for (const resource of PERMISSION_RESOURCES) {
    const allowed = statement[resource].filter((action) =>
      list.some((permissions) => {
        const actions: readonly string[] | undefined = permissions[resource]
        return actions?.includes(action) === true
      })
    )
    if (allowed.length > 0) merged[resource] = [...allowed]
  }
  return merged
}

/**
 * What a member's role allows: everything for the owner, otherwise the union
 * of its roles. A role that no longer exists grants nothing, so access is
 * denied by default.
 */
export function resolvePermissions(
  role: string,
  storedByKey: ReadonlyMap<string, RolePermissions>
): RolePermissions {
  if (hasOwnerRole(role)) return ALL_PERMISSIONS
  return mergePermissions(
    roleParts(role).map((key) => storedByKey.get(key) ?? {})
  )
}
