import {
  managesCalendars,
  type PermissionCatalogEntry,
  type RoleCalendarAccess,
} from "api/spaces-shared"

import type { PermissionMap, RoleCalendar, SpaceRole } from "@/lib/spaces/types"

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

function plural(count: number, one: string, many: string): string {
  return count === 1 ? one : many
}

/** "vê 3 calendários" / "não vê calendários"; null when nothing is restricted. */
function calendarPhrase(
  role: Pick<SpaceRole, "permissions" | "calendarAccess">
): string | null {
  const { restricted, levels } = role.calendarAccess
  if (!restricted || managesCalendars(role.permissions)) return null
  const count = Object.keys(levels).length
  if (count === 0) return "não vê calendários"
  return `vê ${count} ${plural(count, "calendário", "calendários")}`
}

/**
 * The level a calendar row shows. A holiday calendar is never "write", even
 * when a stale one is stored.
 */
export function levelOf(
  access: RoleCalendarAccess,
  calendar: Pick<RoleCalendar, "id" | "kind">
): "write" | "read" | "hidden" {
  const level = access.levels[calendar.id]
  if (!level) return "hidden"
  return calendar.kind === "holidays" ? "read" : level
}

/**
 * The sentence under the calendar list, in plain words:
 * "Vê 3 de 4 calendários e cria eventos em 1."
 */
export function summarizeCalendarAccess(
  calendars: readonly RoleCalendar[],
  access: RoleCalendarAccess
): string {
  const levels = calendars.map((calendar) => levelOf(access, calendar))
  const seen = levels.filter((level) => level !== "hidden").length
  const writes = levels.filter((level) => level === "write").length
  const total = calendars.length

  if (seen === 0) return "Não vê nenhum calendário do espaço."
  const head = `Vê ${seen} de ${total} ${plural(total, "calendário", "calendários")}`
  return writes === 0
    ? `${head}, sem criar eventos.`
    : `${head} e cria eventos em ${writes}.`
}

/** One short line: "Convida e remove membros", "Só acesso", "Pode tudo". */
export function summarizePermissions(
  role: Pick<SpaceRole, "isOwner" | "permissions" | "calendarAccess">,
  catalog: readonly PermissionCatalogEntry[]
): string {
  if (role.isOwner) return "Pode tudo"

  const calendars = calendarPhrase(role)
  const granted = new Set(toKeys(role.permissions, catalog))
  if (granted.size === 0) {
    return calendars ? sentence([calendars]) : "Só acesso"
  }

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
  if (has("audit:read")) parts.push("vê a auditoria")
  if (calendars) parts.push(calendars)

  return sentence(parts)
}

export function memberCountLabel(count: number): string {
  return count === 1 ? "membro" : "membros"
}
