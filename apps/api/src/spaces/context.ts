import { and, eq } from "drizzle-orm"
import { createMiddleware } from "hono/factory"

import {
  calendarGrantsSql,
  FULL_ACCESS,
  parseGrants,
  resolveCalendarAccess,
  type CalendarAccess,
} from "../calendar/member-access"
import { getDb } from "../db"
import { memberAccess, members } from "../db/schema"
import { ApiError } from "../http/errors"
import type { SessionEnv } from "../http/session"
import type { Executor } from "./db"
import { hasOwnerRole } from "./permissions"
import {
  ALL_PERMISSIONS,
  canGrant,
  managesCalendars,
  sanitizePermissions,
  type PermissionMap,
} from "./shared"

export type SpaceContext = {
  organizationId: string
  memberId: string
  isOwner: boolean
  /** What the caller may do in the space (everything for the owner). */
  permissions: PermissionMap
  /** The shared calendars the caller reaches. */
  calendarAccess: CalendarAccess
}

export type SpaceEnv = {
  Variables: SessionEnv["Variables"] & { space: SpaceContext }
}

/**
 * The membership row with what it holds, as ONE statement: the stored access
 * (nothing stored reads as "Básico") and, for a restricted member, their
 * grants as a scalar subquery. Callers add their own `where`.
 */
function memberContextQuery(executor: Executor) {
  return executor
    .select({
      id: members.id,
      role: members.role,
      permissions: memberAccess.permissions,
      calendarsRestricted: memberAccess.calendarsRestricted,
      grants: calendarGrantsSql({
        id: members.id,
        organizationId: members.organizationId,
        restricted: memberAccess.calendarsRestricted,
      }),
    })
    .from(members)
    .leftJoin(memberAccess, eq(memberAccess.memberId, members.id))
}

type MemberContextRow = Awaited<ReturnType<typeof memberContextQuery>>[number]

const OWNER_CONTEXT = {
  isOwner: true,
  permissions: ALL_PERMISSIONS,
  calendarAccess: FULL_ACCESS,
} as const

function contextFromRow(
  organizationId: string,
  member: { id: string; role: string },
  row: Pick<
    MemberContextRow,
    "permissions" | "calendarsRestricted" | "grants"
  > | null
): SpaceContext {
  const base = { organizationId, memberId: member.id }
  if (hasOwnerRole(member.role)) return { ...base, ...OWNER_CONTEXT }

  const permissions = sanitizePermissions(row?.permissions)
  const restricted = row?.calendarsRestricted ?? false
  // Grants only matter for a restricted member who does not manage calendars.
  const levels =
    restricted && !managesCalendars(permissions) ? parseGrants(row?.grants) : {}
  return {
    ...base,
    isOwner: false,
    permissions,
    calendarAccess: resolveCalendarAccess({
      isOwner: false,
      permissions,
      calendarAccess: { restricted, levels },
    }),
  }
}

/**
 * What one member holds right now, read from the stored rows: the owner holds
 * everything (no query), anyone else what `member_access` says, in one
 * statement.
 */
export async function resolveMemberContext(
  executor: Executor,
  organizationId: string,
  member: { id: string; role: string }
): Promise<SpaceContext> {
  if (hasOwnerRole(member.role))
    return contextFromRow(organizationId, member, null)

  const [row] = await memberContextQuery(executor)
    .where(
      and(eq(members.id, member.id), eq(members.organizationId, organizationId))
    )
    .limit(1)
  return contextFromRow(organizationId, member, row ?? null)
}

/**
 * Resolves the caller's membership in their active space, in one statement. A
 * session whose active space is gone, or where they are no longer a member,
 * is treated as having none, so a stale session never acts on someone else's
 * space.
 */
async function loadSpaceContext(
  userId: string,
  organizationId: string | null | undefined
): Promise<SpaceContext> {
  if (!organizationId) {
    throw new ApiError(400, "NO_ACTIVE_SPACE", "No active space")
  }

  const [member] = await memberContextQuery(getDb())
    .where(
      and(
        eq(members.organizationId, organizationId),
        eq(members.userId, userId)
      )
    )
    .limit(1)

  if (!member) throw new ApiError(400, "NO_ACTIVE_SPACE", "No active space")
  return contextFromRow(organizationId, member, member)
}

/** Needs `requireSession` first. */
export const requireSpace = createMiddleware<SpaceEnv>(async (c, next) => {
  const space = await loadSpaceContext(
    c.var.user.id,
    c.var.session.activeOrganizationId
  )
  c.set("space", space)
  await next()
})

/** Throws FORBIDDEN unless the caller holds every listed action. */
export function requirePermission(space: SpaceContext, request: PermissionMap) {
  if (!canGrant(space.permissions, request)) {
    throw new ApiError(403, "FORBIDDEN", "You are not allowed to do this")
  }
}

export function requireOwner(space: SpaceContext) {
  if (!space.isOwner) {
    throw new ApiError(403, "FORBIDDEN", "Only the owner can do this")
  }
}
