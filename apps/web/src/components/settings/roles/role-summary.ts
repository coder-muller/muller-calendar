import type { PermissionCatalogEntry } from "api/spaces-shared"

import type { PermissionMap, SpaceRole } from "@/lib/spaces/types"

/** "invitation:create": one checkbox of the editor. */
export type PermissionKey = `${string}:${string}`

export function toKey(resource: string, action: string): PermissionKey {
  return `${resource}:${action}`
}

/** Only what the catalog knows, so a stale action never reaches the form. */
export function toKeys(
  permissions: PermissionMap,
  catalog: readonly PermissionCatalogEntry[]
): PermissionKey[] {
  return catalog.flatMap((entry) =>
    entry.actions
      .filter(({ action }) => permissions[entry.resource]?.includes(action))
      .map(({ action }) => toKey(entry.resource, action))
  )
}

export function toPermissionMap(keys: readonly string[]): PermissionMap {
  const map: PermissionMap = {}
  for (const key of keys) {
    const [resource, action] = key.split(":")
    if (!resource || !action) continue
    map[resource] = [...(map[resource] ?? []), action]
  }
  return map
}

function sentence(parts: string[]): string {
  const text =
    parts.length > 1
      ? `${parts.slice(0, -1).join(", ")} e ${parts[parts.length - 1]}`
      : (parts[0] ?? "")
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** One short line: "Convida e remove membros", "Só acesso", "Pode tudo". */
export function summarizePermissions(
  role: Pick<SpaceRole, "isOwner" | "permissions">,
  catalog: readonly PermissionCatalogEntry[]
): string {
  if (role.isOwner) return "Pode tudo"

  const granted = new Set(toKeys(role.permissions, catalog))
  if (granted.size === 0) return "Só acesso"

  const all = catalog.flatMap((entry) =>
    entry.actions.map(({ action }) => toKey(entry.resource, action))
  )
  if (granted.size === all.length) return "Pode tudo"

  const has = (key: PermissionKey) => granted.has(key)
  const parts: string[] = []

  if (has("invitation:create") && has("invitation:cancel")) {
    parts.push("gerencia convites")
  } else if (has("invitation:create")) {
    parts.push("convida")
  } else if (has("invitation:cancel")) {
    parts.push("cancela convites")
  }

  if (has("member:update")) parts.push("altera cargos de membros")
  if (has("member:delete")) parts.push("remove membros")

  if (has("ac:create") || has("ac:update") || has("ac:delete")) {
    parts.push("gerencia cargos")
  } else if (has("ac:read")) {
    parts.push("vê os cargos")
  }

  if (has("organization:update")) parts.push("edita o espaço")

  return sentence(parts)
}

export function memberCountLabel(count: number): string {
  return count === 1 ? "membro" : "membros"
}
