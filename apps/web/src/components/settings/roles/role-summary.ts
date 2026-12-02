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

/** What each resource lets a role do, in the order people care about. */
const PHRASES: Record<string, string> = {
  invitation: "convida",
  member: "gerencia membros",
  ac: "gerencia cargos",
  organization: "edita o espaço",
}

function sentence(parts: string[]): string {
  const text =
    parts.length > 1
      ? `${parts.slice(0, -1).join(", ")} e ${parts[parts.length - 1]}`
      : (parts[0] ?? "")
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** One short line: "Convida e gerencia membros", "Só acesso", "Pode tudo". */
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

  const missing = all.filter((key) => !granted.has(key))
  if (missing.length === 1 && missing[0] === "organization:delete") {
    return "Tudo, menos excluir o espaço"
  }

  const parts: string[] = []
  const has = (resource: string) =>
    [...granted].some((key) => key.startsWith(`${resource}:`))

  const canInvite = has("invitation")
  const canManageMembers = has("member")
  if (canInvite && canManageMembers) {
    parts.push("convida e gerencia membros")
  } else if (canInvite) {
    parts.push(PHRASES.invitation ?? "")
  } else if (canManageMembers) {
    parts.push(PHRASES.member ?? "")
  }
  if (has("ac")) parts.push(PHRASES.ac ?? "")
  if (granted.has("organization:update")) parts.push(PHRASES.organization ?? "")
  if (granted.has("organization:delete")) parts.push("exclui o espaço")

  return sentence(parts.filter(Boolean))
}

export function memberCountLabel(count: number): string {
  return count === 1 ? "membro" : "membros"
}
