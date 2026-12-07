import { and, eq, getTableName, sql, type SQL } from "drizzle-orm"
import type { PgColumn } from "drizzle-orm/pg-core"

import { calendars, memberAccess, memberCalendarAccess } from "../db/schema"
import { ApiError } from "../http/errors"
import { anyOf, type Executor } from "../spaces/db"
import {
  ACCESS_PRESETS,
  ALL_PERMISSIONS,
  canGrant,
  diffPermissions,
  managesCalendars,
  sanitizePermissions,
  type MemberAccess,
  type MemberCalendarAccess,
  type PermissionMap,
} from "../spaces/shared"
import { isCalendarAccessLevel, type CalendarAccessLevel } from "./shared"

/**
 * Which shared calendars a member reaches: all of them, or only the listed
 * ones (a calendar missing from `levels` is hidden).
 */
export type CalendarAccess =
  | { full: true }
  | { full: false; levels: ReadonlyMap<string, CalendarAccessLevel> }

export const FULL_ACCESS: CalendarAccess = { full: true }

const RANK: Record<CalendarAccessLevel, number> = { read: 1, write: 2 }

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
 * What a member's stored access gives. The owner, anyone with a `calendar.*`
 * permission and anyone not restricted reach everything (future calendars
 * included); a restricted member reaches only what was granted, and a
 * calendar created later is hidden from them until granted (deny by default).
 */
export function resolveCalendarAccess(input: {
  isOwner: boolean
  permissions: PermissionMap
  calendarAccess: MemberCalendarAccess
}): CalendarAccess {
  if (
    input.isOwner ||
    managesCalendars(input.permissions) ||
    !input.calendarAccess.restricted
  ) {
    return FULL_ACCESS
  }
  const levels = new Map<string, CalendarAccessLevel>()
  for (const [calendarId, level] of Object.entries(
    input.calendarAccess.levels
  )) {
    if (isCalendarAccessLevel(level)) levels.set(calendarId, level)
  }
  return { full: false, levels }
}

/** A calendar access in the shape the API returns. */
export function calendarAccessToWire(
  access: CalendarAccess
): MemberCalendarAccess {
  return access.full
    ? { restricted: false, levels: {} }
    : {
        restricted: true,
        levels: Object.fromEntries(
          [...access.levels].toSorted(([a], [b]) => a.localeCompare(b))
        ),
      }
}

/** The level `access` gives on one shared calendar (undefined = hidden). */
export function levelOn(
  access: CalendarAccess,
  calendarId: string
): CalendarAccessLevel | undefined {
  return access.full ? "write" : access.levels.get(calendarId)
}

/**
 * Privilege rule: `actor` may hand out (or touch) `target` only if it reaches
 * at least what `target` does, calendar by calendar. Full access covers
 * anything; only full access covers full access.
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

function notGrantable(message: string) {
  return new ApiError(403, "PERMISSION_NOT_GRANTABLE", message)
}

/** What the actor of a privilege check holds. */
export type AccessHolder = {
  permissions: PermissionMap
  calendarAccess: CalendarAccess
}

/** Whether `holder` holds every permission and reaches every calendar. */
export function holdsFullAccess(holder: AccessHolder) {
  return (
    canGrant(holder.permissions, ALL_PERMISSIONS) && holder.calendarAccess.full
  )
}

/**
 * The privilege rule for touching someone who holds `target` (removing them,
 * cancelling an invitation of theirs): nothing they hold may be above you.
 */
export function assertCanTouch(holder: AccessHolder, target: MemberAccess) {
  const targetCalendars = resolveCalendarAccess({
    isOwner: false,
    ...target,
  })
  if (
    !canGrant(holder.permissions, target.permissions) ||
    !calendarAccessCovers(holder.calendarAccess, targetCalendars)
  ) {
    throw notGrantable("You cannot touch someone with more access than yours")
  }
}

/** The shared calendars of a space a save can name. */
export type SharedCalendarRef = { id: string; kind: string }

/**
 * Judges `actor` replacing `before` with `next` (the privilege rule, as a
 * diff against what is stored) and returns what to store.
 *
 * - Unknown permission keys are dropped; only shared calendars of the space
 *   count, holidays are capped at "read".
 * - Every permission added or removed must be one the actor holds.
 * - Every calendar whose level changes must be covered by the actor's own
 *   level, both the old and the new one; flipping between "every calendar"
 *   and a list needs full calendar access, since it changes the future too.
 * - A calendar the actor cannot see keeps its stored level (the editor never
 *   shows it, so it cannot be a deliberate removal).
 * - A member with a `calendar.*` permission always reaches everything, so
 *   their calendar list is stored empty and unrestricted.
 */
export function planMemberAccess(input: {
  actor: AccessHolder
  shared: readonly SharedCalendarRef[]
  before: MemberAccess
  next: MemberAccess
}): MemberAccess {
  const { actor, shared, before } = input
  const permissions = sanitizePermissions(input.next.permissions)

  const { added, removed } = diffPermissions(
    sanitizePermissions(before.permissions),
    permissions
  )
  const touched: Record<string, string[]> = {}
  for (const entry of [...added, ...removed]) {
    const [resource = "", action = ""] = entry.split(".")
    touched[resource] = [...(touched[resource] ?? []), action]
  }
  if (!canGrant(actor.permissions, touched)) {
    throw notGrantable("You cannot grant or remove permissions you do not have")
  }

  const beforeAccess = resolveCalendarAccess({
    isOwner: false,
    ...before,
  })
  const kinds = new Map(shared.map((item) => [item.id, item.kind]))

  let calendarAccess: MemberCalendarAccess
  if (managesCalendars(permissions) || !input.next.calendarAccess.restricted) {
    calendarAccess = { restricted: false, levels: {} }
  } else {
    const levels: Record<string, CalendarAccessLevel> = {}
    for (const [calendarId, kind] of kinds) {
      const stored = beforeAccess.full
        ? undefined
        : beforeAccess.levels.get(calendarId)
      const sent = input.next.calendarAccess.levels[calendarId]
      const hiddenFromActor =
        !actor.calendarAccess.full &&
        !actor.calendarAccess.levels.has(calendarId)
      const level = hiddenFromActor
        ? stored
        : sent !== undefined && isCalendarAccessLevel(sent)
          ? sent
          : undefined
      if (level) levels[calendarId] = capLevel(kind, level)
    }
    calendarAccess = { restricted: true, levels }
  }

  const afterAccess = resolveCalendarAccess({
    isOwner: false,
    permissions,
    calendarAccess,
  })
  if (beforeAccess.full !== afterAccess.full) {
    if (!actor.calendarAccess.full) {
      throw notGrantable(
        "Only someone who reaches every calendar can switch between all calendars and a list"
      )
    }
  } else if (!beforeAccess.full && !afterAccess.full) {
    for (const calendarId of kinds.keys()) {
      const was = beforeAccess.levels.get(calendarId)
      const now = afterAccess.levels.get(calendarId)
      if (was === now) continue
      const mine = levelOn(actor.calendarAccess, calendarId)
      if (
        (was !== undefined && !levelCovers(mine, was)) ||
        (now !== undefined && !levelCovers(mine, now))
      ) {
        throw notGrantable("You cannot change access to a calendar you lack")
      }
    }
  }

  return { permissions, calendarAccess }
}

/** The access of a member with no row: "Básico". */
export const BASIC_ACCESS: MemberAccess = ACCESS_PRESETS.basic

/**
 * A restricted member's grants as one scalar subquery: a JSON object of
 * calendar id → level, so a member's stored access costs no query of its own.
 * The join keeps a stale row of another space (or of a calendar that is not
 * shared) from ever granting anything, and caps holidays at "read". Null for a
 * member who is not restricted (their grants never count). Read it with
 * `parseGrants`.
 */
export function calendarGrantsSql(member: {
  id: PgColumn
  organizationId: PgColumn
  restricted: PgColumn
}) {
  // Drizzle leaves the table off a column when a query reads one table, which
  // would make these references ambiguous inside the subquery: always qualify.
  const id = qualified(member.id)
  const organizationId = qualified(member.organizationId)
  const grantMember = qualified(memberCalendarAccess.memberId)
  const grantCalendar = qualified(memberCalendarAccess.calendarId)
  const grantOrganization = qualified(memberCalendarAccess.organizationId)
  const grantLevel = qualified(memberCalendarAccess.level)
  const calendarId = qualified(calendars.id)
  const calendarOrganization = qualified(calendars.organizationId)
  return sql<unknown>`case when ${qualified(member.restricted)} then (
    select coalesce(
      jsonb_object_agg(
        ${grantCalendar},
        case when ${qualified(calendars.kind)} = 'holidays' then 'read' else ${grantLevel} end
      ),
      '{}'::jsonb
    )
    from ${memberCalendarAccess}
    inner join ${calendars} on ${calendarId} = ${grantCalendar}
    where ${grantMember} = ${id}
      and ${grantOrganization} = ${organizationId}
      and ${calendarOrganization} = ${organizationId}
      and ${qualified(calendars.visibility)} = 'space'
  ) end`
}

function qualified(column: PgColumn) {
  return sql.raw(`"${getTableName(column.table)}"."${column.name}"`)
}

/** The value of `calendarGrantsSql`, keeping only known levels. */
export function parseGrants(
  value: unknown
): Record<string, CalendarAccessLevel> {
  let object: unknown = value
  if (typeof object === "string") {
    try {
      object = JSON.parse(object)
    } catch {
      return {}
    }
  }
  const grants: Record<string, CalendarAccessLevel> = {}
  if (typeof object !== "object" || object === null) return grants
  for (const [calendarId, level] of Object.entries(object)) {
    if (isCalendarAccessLevel(level)) grants[calendarId] = level
  }
  return grants
}

/** A stored row with its grants as the access it stands for. */
export function accessFromRow(
  row: { permissions: unknown; calendarsRestricted: boolean } | undefined,
  grants: Record<string, CalendarAccessLevel> | undefined
): MemberAccess {
  if (!row) return BASIC_ACCESS
  return {
    permissions: sanitizePermissions(row.permissions),
    calendarAccess: {
      restricted: row.calendarsRestricted,
      // Grants only count for a restricted member.
      levels: row.calendarsRestricted ? (grants ?? {}) : {},
    },
  }
}

/**
 * The stored access of the given members (or all of a space), by member id.
 * A member with no row reads as "Básico". The owner has no row either, so
 * callers settle the owner before using this.
 */
async function loadMemberAccess(
  executor: Executor,
  organizationId: string,
  memberIds?: readonly string[]
): Promise<Map<string, MemberAccess>> {
  if (memberIds?.length === 0) return new Map()
  return readMemberAccess(
    executor,
    and(
      eq(memberAccess.organizationId, organizationId),
      memberIds ? anyOf(memberAccess.memberId, memberIds) : undefined
    )
  )
}

/**
 * The stored access of memberships that may sit in different spaces, in one
 * statement (a member id belongs to one space; its grants are read against it).
 */
export async function loadMembershipsAccess(
  executor: Executor,
  memberIds: readonly string[]
): Promise<Map<string, MemberAccess>> {
  if (memberIds.length === 0) return new Map()
  return readMemberAccess(executor, anyOf(memberAccess.memberId, memberIds))
}

async function readMemberAccess(executor: Executor, where: SQL | undefined) {
  const rows = await executor
    .select({
      memberId: memberAccess.memberId,
      permissions: memberAccess.permissions,
      calendarsRestricted: memberAccess.calendarsRestricted,
      grants: calendarGrantsSql({
        id: memberAccess.memberId,
        organizationId: memberAccess.organizationId,
        restricted: memberAccess.calendarsRestricted,
      }),
    })
    .from(memberAccess)
    .where(where)
  return new Map(
    rows.map((row) => [
      row.memberId,
      accessFromRow(row, parseGrants(row.grants)),
    ])
  )
}

/** One member's stored access ("Básico" when none is stored). */
export async function loadOneMemberAccess(
  executor: Executor,
  organizationId: string,
  memberId: string
): Promise<MemberAccess> {
  const found = await loadMemberAccess(executor, organizationId, [memberId])
  return found.get(memberId) ?? BASIC_ACCESS
}

/**
 * Replaces a member's stored access. Call inside a transaction that holds the
 * member's row lock, so two saves of one member take turns: otherwise their
 * deletes and inserts interleave into merged grants or a key violation.
 * A basic access removes the row, so the member reads as "Básico" again.
 */
export async function writeMemberAccess(
  tx: Executor,
  organizationId: string,
  memberId: string,
  access: MemberAccess
) {
  const { permissions, calendarAccess } = access
  const isBasic =
    Object.keys(permissions).length === 0 && !calendarAccess.restricted

  const entries = Object.entries(calendarAccess.levels)
  // In order: the grants are deleted before they are inserted again.
  await tx
    .delete(memberCalendarAccess)
    .where(eq(memberCalendarAccess.memberId, memberId))
  if (isBasic) {
    await tx.delete(memberAccess).where(eq(memberAccess.memberId, memberId))
    return
  }
  await tx
    .insert(memberAccess)
    .values({
      memberId,
      organizationId,
      permissions,
      calendarsRestricted: calendarAccess.restricted,
    })
    .onConflictDoUpdate({
      target: memberAccess.memberId,
      set: {
        permissions,
        calendarsRestricted: calendarAccess.restricted,
        updatedAt: new Date(),
      },
    })
  if (calendarAccess.restricted && entries.length > 0) {
    await tx.insert(memberCalendarAccess).values(
      entries.map(([calendarId, level]) => ({
        memberId,
        calendarId,
        organizationId,
        level,
      }))
    )
  }
}
