import type { CalendarColor, CalendarKind } from "api/calendar-shared"
import {
  ACCESS_PRESETS,
  ALL_PERMISSIONS,
  PERMISSION_CATALOG,
  PERMISSION_RESOURCES,
  canGrant,
  diffPermissions,
  managesCalendars,
  permissionEntries,
  presetOf,
  sanitizePermissions,
  statement,
  type AccessPresetKey,
  type MemberAccess,
  type MemberCalendarAccess,
  type PermissionMap,
  type PermissionResource,
} from "api/spaces-shared"

/**
 * Pure rules of the member access screen: how an access reads (preset,
 * summary), how a change is built, and when the viewer may make it. The
 * server enforces the same rules (`planMemberAccess`); these mirror them so a
 * control can be disabled, with a reason, before it is tried.
 */

export type Preset = AccessPresetKey | "custom"

/** What a member reaches on one calendar. "hidden" = not granted. */
export type AccessLevel = "write" | "read" | "hidden"

export type CalendarRef = {
  id: string
  name: string
  color: CalendarColor
  kind: CalendarKind
}

/** What the viewer holds: their own row of `GET /api/spaces/current`. */
export type Viewer = {
  isOwner: boolean
  permissions: PermissionMap
  calendarAccess: MemberCalendarAccess
}

export const PRESET_LABEL: Record<Preset, string> = {
  basic: "Básico",
  full: "Acesso total",
  custom: "Personalizado",
}

export const PRESET_HINT: Record<AccessPresetKey, string> = {
  basic: "Vê e cria eventos nos calendários. Não muda nada do espaço.",
  full: "Pode tudo, menos excluir o espaço ou transferi-lo.",
}

export const LEVEL_LABEL: Record<AccessLevel, string> = {
  write: "Cria eventos",
  read: "Só vê",
  hidden: "Oculto",
}

export const REASON_PERMISSION =
  "Você não tem essa permissão, então não pode mudá-la."
export const REASON_ALL_CALENDARS =
  "Só quem acessa todos os calendários pode mudar isso."
export const REASON_CALENDAR =
  "Você não tem esse acesso a este calendário, então não pode mudá-lo."
export const REASON_OUTRANKED = "Essa pessoa tem mais acesso do que você."
export const CALENDARS_LOCKED = "Quem gerencia calendários sempre acessa todos."

// ------------------------------------------------------------ permissions

type PermissionItem = {
  /** "resource.action", the key of one switch. */
  key: string
  resource: PermissionResource
  action: string
  label: string
  description: string
}

export type PermissionGroup = {
  id: string
  label: string
  items: PermissionItem[]
}

/** How the catalog's resources are grouped on screen. */
const GROUP_LAYOUT: readonly {
  id: string
  label: string
  resources: readonly PermissionResource[]
}[] = [
  { id: "space", label: "Espaço", resources: ["organization", "audit"] },
  { id: "people", label: "Pessoas", resources: ["invitation", "member"] },
  {
    id: "calendars",
    label: "Calendários",
    resources: ["calendar", "template"],
  },
  { id: "events", label: "Eventos de outras pessoas", resources: ["event"] },
]

function itemsOf(resource: PermissionResource): PermissionItem[] {
  const entry = PERMISSION_CATALOG.find((item) => item.resource === resource)
  return (entry?.actions ?? []).map((action) => ({
    key: `${resource}.${action.action}`,
    resource,
    action: action.action,
    label: action.label,
    description: action.description,
  }))
}

function buildGroups(): PermissionGroup[] {
  const placed = new Set<PermissionResource>(
    GROUP_LAYOUT.flatMap((group) => group.resources)
  )
  const groups = GROUP_LAYOUT.map((group) => ({
    id: group.id,
    label: group.label,
    items: group.resources.flatMap(itemsOf),
  }))
  // A resource added to the catalog later still shows up.
  const rest = PERMISSION_RESOURCES.filter(
    (resource) => !placed.has(resource)
  ).flatMap(itemsOf)
  if (rest.length > 0)
    groups.push({ id: "other", label: "Outras", items: rest })
  return groups.filter((group) => group.items.length > 0)
}

export const PERMISSION_GROUPS: readonly PermissionGroup[] = buildGroups()

/** Whether `permissions` holds "resource.action". */
export function holds(permissions: PermissionMap, key: string): boolean {
  return permissionEntries(permissions).includes(key)
}

function splitKey(key: string): [string, string] {
  const [resource = "", action = ""] = key.split(".")
  return [resource, action]
}

function permissionCount(access: MemberAccess): number {
  return permissionEntries(sanitizePermissions(access.permissions)).length
}

// ----------------------------------------------------------- calendar reach

/** Whether the access reaches every calendar, future ones included. */
export function reachesAll(access: {
  permissions: PermissionMap
  calendarAccess: MemberCalendarAccess
}): boolean {
  return (
    !access.calendarAccess.restricted || managesCalendars(access.permissions)
  )
}

/** The level an access gives on one calendar. */
export function levelOf(
  access: MemberAccess,
  calendar: CalendarRef
): AccessLevel {
  if (reachesAll(access)) return calendar.kind === "holidays" ? "read" : "write"
  return access.calendarAccess.levels[calendar.id] ?? "hidden"
}

/** How many of `calendars` the access reaches. */
export function reachedCount(
  access: MemberAccess,
  calendars: readonly CalendarRef[]
): number {
  if (reachesAll(access)) return calendars.length
  return calendars.filter((calendar) => levelOf(access, calendar) !== "hidden")
    .length
}

// ----------------------------------------------------------------- reading

/** Which preset the access equals; anything else is "custom". */
export function presetKeyOf(access: MemberAccess): Preset {
  return presetOf(access)
}

/** "3 permissões · 2 calendários": what makes a custom access custom. */
export function customDetail(
  access: MemberAccess,
  calendars: readonly CalendarRef[]
): string {
  const parts: string[] = []
  const count = permissionCount(access)
  parts.push(
    count === 0
      ? "Sem permissões"
      : `${count} ${count === 1 ? "permissão" : "permissões"}`
  )
  if (!reachesAll(access)) {
    const reached = reachedCount(access, calendars)
    parts.push(
      reached === 0
        ? "Nenhum calendário"
        : `${reached} ${reached === 1 ? "calendário" : "calendários"}`
    )
  }
  return parts.join(" · ")
}

/** What a list row says: "Básico", "Acesso total" or "Personalizado · 3 permissões". */
export function accessSummary(
  access: MemberAccess,
  calendars: readonly CalendarRef[]
): string {
  const preset = presetKeyOf(access)
  if (preset !== "custom") return PRESET_LABEL[preset]
  return `${PRESET_LABEL.custom} · ${customDetail(access, calendars)}`
}

// ---------------------------------------------------------------- changing

function clone(access: MemberAccess): MemberAccess {
  return {
    permissions: sanitizePermissions(access.permissions),
    calendarAccess: {
      restricted: access.calendarAccess.restricted,
      levels: { ...access.calendarAccess.levels },
    },
  }
}

/** The access a preset stands for. */
export function applyPreset(key: AccessPresetKey): MemberAccess {
  return clone(ACCESS_PRESETS[key])
}

/** Turns one permission on or off. Managing calendars reaches them all. */
export function withPermission(
  access: MemberAccess,
  key: string,
  on: boolean
): MemberAccess {
  const [resource, action] = splitKey(key)
  const raw: Record<string, string[]> = {}
  for (const name of PERMISSION_RESOURCES) {
    const actions: readonly string[] = statement[name]
    raw[name] = actions.filter((item) =>
      name === resource && item === action
        ? on
        : holds(access.permissions, `${name}.${item}`)
    )
  }
  const permissions = sanitizePermissions(raw)
  return {
    permissions,
    calendarAccess: managesCalendars(permissions)
      ? { restricted: false, levels: {} }
      : {
          restricted: access.calendarAccess.restricted,
          levels: { ...access.calendarAccess.levels },
        },
  }
}

/**
 * "Todos os calendários" on, or off to a list that starts as what the member
 * reaches now (everything).
 */
export function withAllCalendars(
  access: MemberAccess,
  calendars: readonly CalendarRef[],
  all: boolean
): MemberAccess {
  const next = clone(access)
  if (all) {
    next.calendarAccess = { restricted: false, levels: {} }
    return next
  }
  next.calendarAccess = {
    restricted: true,
    levels: Object.fromEntries(
      calendars.map((calendar) => [
        calendar.id,
        calendar.kind === "holidays" ? "read" : "write",
      ])
    ),
  }
  return next
}

/** Sets the level on one calendar of a restricted access. */
export function withCalendarLevel(
  access: MemberAccess,
  calendarId: string,
  level: AccessLevel
): MemberAccess {
  const next = clone(access)
  const levels = { ...next.calendarAccess.levels }
  if (level === "hidden") delete levels[calendarId]
  else levels[calendarId] = level
  next.calendarAccess = { restricted: true, levels }
  return next
}

// ---------------------------------------------------------------- the rule

const RANK = { read: 1, write: 2 } as const

function covers(
  have: "read" | "write" | undefined,
  need: "read" | "write"
): boolean {
  return have !== undefined && RANK[have] >= RANK[need]
}

/** What the viewer reaches on a calendar: undefined = nothing. */
function viewerLevel(
  viewer: Viewer,
  calendarId: string
): "read" | "write" | undefined {
  if (viewer.isOwner || reachesAll(viewer)) return "write"
  return viewer.calendarAccess.levels[calendarId]
}

/**
 * Why the viewer may not turn `before` into `after`, or null when they may.
 * The same rule the server applies: only permissions the viewer holds can be
 * granted or removed, only someone who reaches every calendar can switch a
 * member between "all" and a list, and a calendar's level only moves within
 * what the viewer has on it.
 */
export function changeBlocker(
  viewer: Viewer,
  calendars: readonly CalendarRef[],
  before: MemberAccess,
  after: MemberAccess
): string | null {
  if (viewer.isOwner) return null

  const { added, removed } = diffPermissions(
    sanitizePermissions(before.permissions),
    sanitizePermissions(after.permissions)
  )
  const touched: Record<string, string[]> = {}
  for (const entry of [...added, ...removed]) {
    const [resource, action] = splitKey(entry)
    touched[resource] = [...(touched[resource] ?? []), action]
  }
  if (!canGrant(viewer.permissions, sanitizePermissions(touched))) {
    return REASON_PERMISSION
  }

  const wasAll = reachesAll(before)
  const isAll = reachesAll(after)
  if (wasAll !== isAll) return reachesAll(viewer) ? null : REASON_ALL_CALENDARS

  if (!isAll) {
    for (const calendar of calendars) {
      const was = before.calendarAccess.levels[calendar.id]
      const now = after.calendarAccess.levels[calendar.id]
      if (was === now) continue
      const mine = viewerLevel(viewer, calendar.id)
      if ((was && !covers(mine, was)) || (now && !covers(mine, now))) {
        return REASON_CALENDAR
      }
    }
  }
  return null
}

/** Whether the viewer holds every permission and reaches every calendar. */
export function holdsFullAccess(viewer: Viewer): boolean {
  if (viewer.isOwner) return true
  return canGrant(viewer.permissions, ALL_PERMISSIONS) && reachesAll(viewer)
}

/**
 * Whether the viewer holds at least what `target` does, so they may touch
 * (remove) them: nothing the target has is above the viewer.
 */
export function outranks(viewer: Viewer, target: MemberAccess): boolean {
  if (viewer.isOwner) return true
  if (!canGrant(viewer.permissions, sanitizePermissions(target.permissions))) {
    return false
  }
  if (reachesAll(viewer)) return true
  if (reachesAll(target)) return false
  return Object.entries(target.calendarAccess.levels).every(([id, level]) =>
    covers(viewerLevel(viewer, id), level)
  )
}
