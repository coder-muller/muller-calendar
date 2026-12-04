import { and, eq, inArray } from "drizzle-orm"

import {
  calendars,
  organizationRoles,
  roleCalendarAccess,
  roleCalendarRestrictions,
} from "../db/schema"
import { ApiError } from "../http/errors"
import type { SpaceContext } from "../spaces/context"
import type { Executor } from "../spaces/db"
import { parseStoredPermissions, roleParts } from "../spaces/permissions"
import {
  managesCalendars,
  type RoleCalendarAccess,
  type RolePermissions,
} from "../spaces/shared"
import { isCalendarAccessLevel, type CalendarAccessLevel } from "./shared"

/**
 * Which shared calendars a member reaches through their roles: all of them,
 * or only the listed ones (a calendar missing from `levels` is hidden).
 */
export type CalendarAccess =
  | { full: true }
  | { full: false; levels: ReadonlyMap<string, CalendarAccessLevel> }

const FULL_ACCESS: CalendarAccess = { full: true }
const NO_ACCESS: CalendarAccess = { full: false, levels: new Map() }

type RoleRef = { id: string; permissions: RolePermissions }

const RANK: Record<CalendarAccessLevel, number> = { read: 1, write: 2 }

function maxLevel(
  a: CalendarAccessLevel | undefined,
  b: CalendarAccessLevel | undefined
): CalendarAccessLevel | undefined {
  if (!a) return b
  if (!b) return a
  return RANK[a] >= RANK[b] ? a : b
}

/** Whether `have` reaches at least `need` (a missing level reaches nothing). */
export function levelCovers(
  have: CalendarAccessLevel | undefined,
  need: CalendarAccessLevel
) {
  return have !== undefined && RANK[have] >= RANK[need]
}

/** The generated holidays calendar can only ever be read. */
export function capLevel(
  kind: string,
  level: CalendarAccessLevel
): CalendarAccessLevel {
  return kind === "holidays" ? "read" : level
}

/**
 * Pure rules (4-6 of the feature): the owner, any role that manages
 * calendars, and any existing role that is not restricted reach everything;
 * a restricted role reaches what it was granted, several roles take the best
 * level per calendar, and a role key that no longer exists grants nothing.
 */
export function resolveCalendarAccess(input: {
  isOwner: boolean
  roleKeys: readonly string[]
  roles: ReadonlyMap<string, RoleRef>
  restrictedRoleIds: ReadonlySet<string>
  grants: ReadonlyMap<string, ReadonlyMap<string, CalendarAccessLevel>>
}): CalendarAccess {
  if (input.isOwner) return FULL_ACCESS

  const levels = new Map<string, CalendarAccessLevel>()
  for (const key of input.roleKeys) {
    const role = input.roles.get(key)
    if (!role) continue
    if (
      managesCalendars(role.permissions) ||
      !input.restrictedRoleIds.has(role.id)
    ) {
      return FULL_ACCESS
    }
    for (const [calendarId, level] of input.grants.get(role.id) ?? []) {
      const best = maxLevel(levels.get(calendarId), level)
      if (best) levels.set(calendarId, best)
    }
  }
  return { full: false, levels }
}

/** The level `access` gives on one shared calendar (undefined = hidden). */
export function levelOn(
  access: CalendarAccess,
  calendarId: string
): CalendarAccessLevel | undefined {
  return access.full ? "write" : access.levels.get(calendarId)
}

/**
 * Privilege rule: `actor` may hand out `target` only if it reaches at least
 * what `target` does, calendar by calendar. Full access covers anything; only
 * full access covers full access.
 */
export function calendarAccessCovers(
  actor: CalendarAccess,
  target: CalendarAccess
): boolean {
  if (actor.full) return true
  if (target.full) return false
  return [...target.levels].every(([calendarId, level]) =>
    levelCovers(actor.levels.get(calendarId), level)
  )
}

/** Restrictions and grants of every role of a space (shared calendars only). */
export type RoleCalendarData = {
  restrictedRoleIds: Set<string>
  grants: Map<string, Map<string, CalendarAccessLevel>>
}

export async function loadRoleCalendarData(
  executor: Executor,
  organizationId: string,
  roleIds?: readonly string[]
): Promise<RoleCalendarData> {
  if (roleIds?.length === 0) {
    return { restrictedRoleIds: new Set(), grants: new Map() }
  }
  const [restrictions, rows] = await Promise.all([
    executor
      .select({ roleId: roleCalendarRestrictions.roleId })
      .from(roleCalendarRestrictions)
      .where(
        and(
          eq(roleCalendarRestrictions.organizationId, organizationId),
          roleIds
            ? inArray(roleCalendarRestrictions.roleId, [...roleIds])
            : undefined
        )
      ),
    // The join keeps a stale row of another space (or of a calendar that is
    // not shared) from ever granting anything, and caps holidays at "read".
    executor
      .select({
        roleId: roleCalendarAccess.roleId,
        calendarId: roleCalendarAccess.calendarId,
        level: roleCalendarAccess.level,
        kind: calendars.kind,
      })
      .from(roleCalendarAccess)
      .innerJoin(calendars, eq(calendars.id, roleCalendarAccess.calendarId))
      .where(
        and(
          eq(roleCalendarAccess.organizationId, organizationId),
          eq(calendars.organizationId, organizationId),
          eq(calendars.visibility, "space"),
          roleIds ? inArray(roleCalendarAccess.roleId, [...roleIds]) : undefined
        )
      ),
  ])

  const grants = new Map<string, Map<string, CalendarAccessLevel>>()
  for (const row of rows) {
    if (!isCalendarAccessLevel(row.level)) continue
    const forRole = grants.get(row.roleId) ?? new Map()
    forRole.set(row.calendarId, capLevel(row.kind, row.level))
    grants.set(row.roleId, forRole)
  }
  return {
    restrictedRoleIds: new Set(restrictions.map((row) => row.roleId)),
    grants,
  }
}

/** The access a role string (comma-separated keys) gives, from fresh reads. */
async function loadAccessForRoles(
  executor: Executor,
  organizationId: string,
  role: string,
  isOwner: boolean,
  knownPermissions?: RolePermissions
): Promise<CalendarAccess> {
  if (isOwner) return FULL_ACCESS
  // The caller's merged permissions already tell whether any role manages
  // calendars, which is full access whatever else is stored.
  if (knownPermissions && managesCalendars(knownPermissions)) {
    return FULL_ACCESS
  }
  const keys = roleParts(role)
  if (keys.length === 0) return NO_ACCESS

  const rows = await executor
    .select({
      id: organizationRoles.id,
      key: organizationRoles.role,
      permission: organizationRoles.permission,
    })
    .from(organizationRoles)
    .where(
      and(
        eq(organizationRoles.organizationId, organizationId),
        inArray(organizationRoles.role, keys)
      )
    )
  const roles = new Map(
    rows.map((row) => [
      row.key,
      { id: row.id, permissions: parseStoredPermissions(row.permission) },
    ])
  )
  // Skip the grants query when nothing restricted can matter.
  const data = await loadRoleCalendarData(
    executor,
    organizationId,
    rows.map((row) => row.id)
  )
  return resolveCalendarAccess({
    isOwner,
    roleKeys: keys,
    roles,
    ...data,
  })
}

/**
 * The caller's calendar access, loaded lazily by the routes that need it
 * (two small queries at most). Managers of calendars and the owner skip them.
 */
export function loadCalendarAccess(
  executor: Executor,
  space: SpaceContext
): Promise<CalendarAccess> {
  return loadAccessForRoles(
    executor,
    space.organizationId,
    space.role,
    space.isOwner,
    space.permissions
  )
}

/**
 * The privilege rule for handing out (or touching someone holding) a role:
 * its calendar access must be within the actor's. The owner always may.
 */
export async function assertCanGrantCalendarAccess(
  executor: Executor,
  space: SpaceContext,
  targetRole: string
) {
  if (space.isOwner) return
  const [actor, target] = await Promise.all([
    loadCalendarAccess(executor, space),
    loadAccessForRoles(executor, space.organizationId, targetRole, false),
  ])
  if (!calendarAccessCovers(actor, target)) {
    throw new ApiError(
      403,
      "ROLE_NOT_ASSIGNABLE",
      "You cannot grant calendar access you do not have"
    )
  }
}

/** What one role gives on its own (for its `assignable` check). */
export function accessOfRole(
  key: string,
  role: RoleRef,
  data: RoleCalendarData
): CalendarAccess {
  return resolveCalendarAccess({
    isOwner: false,
    roleKeys: [key],
    roles: new Map([[key, role]]),
    ...data,
  })
}

/** A role's own stored access in the shape the API returns. */
export function roleCalendarAccessOf(
  role: RoleRef,
  data: RoleCalendarData,
  visibleCalendarIds: ReadonlySet<string>
): RoleCalendarAccess {
  const levels: RoleCalendarAccess["levels"] = {}
  for (const [calendarId, level] of data.grants.get(role.id) ?? []) {
    if (visibleCalendarIds.has(calendarId)) levels[calendarId] = level
  }
  return { restricted: data.restrictedRoleIds.has(role.id), levels }
}

function forbidden() {
  return new ApiError(403, "FORBIDDEN", "You are not allowed to do this")
}

export type CalendarAccessInput = {
  restricted: boolean
  levels: Readonly<Record<string, CalendarAccessLevel>>
}

/** What saving a role's calendar access will change (see `planCalendarAccess`). */
export type CalendarAccessPlan = {
  restricted: boolean
  /** Whose stored grants are replaced: every calendar, or just these. */
  replace: "all" | string[]
  grants: Map<string, CalendarAccessLevel>
}

/**
 * Judges a role's new calendar access on behalf of `actor` (rule 7: nobody
 * grants more than they have) and says what to write. `visible` are the
 * shared calendars the actor sees; anything else in `input` is ignored, and a
 * non-owner never touches the stored grants of calendars they cannot see.
 *
 * Grants exist only for restricted roles: unrestricting clears them, so a
 * stale grant can never come back when someone with less access restricts the
 * role again.
 */
export function planCalendarAccess(input: {
  actor: CalendarAccess
  visible: readonly { id: string; kind: string }[]
  next: CalendarAccessInput
  /** Whether the role is restricted today (true for a role being created). */
  currentlyRestricted: boolean
}): CalendarAccessPlan {
  const { actor, next } = input
  if (!next.restricted) {
    // Reaching everything (including what is created later) needs it yourself.
    if (input.currentlyRestricted && !actor.full) throw forbidden()
    return { restricted: false, replace: "all", grants: new Map() }
  }

  const kinds = new Map(input.visible.map((item) => [item.id, item.kind]))
  const grants = new Map<string, CalendarAccessLevel>()
  for (const [calendarId, level] of Object.entries(next.levels)) {
    const kind = kinds.get(calendarId)
    if (kind === undefined) continue
    const capped = capLevel(kind, level)
    if (!levelCovers(levelOn(actor, calendarId), capped)) throw forbidden()
    grants.set(calendarId, capped)
  }
  return { restricted: true, replace: [...kinds.keys()], grants }
}

/** Writes a plan; call inside a transaction. */
export async function applyCalendarAccess(
  tx: Executor,
  organizationId: string,
  roleId: string,
  plan: CalendarAccessPlan
) {
  // Concurrent saves of one role take turns: otherwise their deletes and
  // inserts interleave into merged grants or a primary key violation.
  await tx
    .select({ id: organizationRoles.id })
    .from(organizationRoles)
    .where(eq(organizationRoles.id, roleId))
    .for("update")

  if (plan.restricted) {
    await tx
      .insert(roleCalendarRestrictions)
      .values({ roleId, organizationId })
      .onConflictDoNothing()
  } else {
    await tx
      .delete(roleCalendarRestrictions)
      .where(eq(roleCalendarRestrictions.roleId, roleId))
  }

  // An empty scope replaces nothing (and `in ()` is not valid SQL anyway).
  if (plan.replace === "all" || plan.replace.length > 0) {
    await tx
      .delete(roleCalendarAccess)
      .where(
        and(
          eq(roleCalendarAccess.roleId, roleId),
          plan.replace === "all"
            ? undefined
            : inArray(roleCalendarAccess.calendarId, plan.replace)
        )
      )
  }
  if (plan.grants.size > 0) {
    await tx.insert(roleCalendarAccess).values(
      [...plan.grants].map(([calendarId, level]) => ({
        roleId,
        calendarId,
        organizationId,
        level,
      }))
    )
  }
}
