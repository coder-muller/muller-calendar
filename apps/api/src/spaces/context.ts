import { and, eq } from "drizzle-orm"
import { createMiddleware } from "hono/factory"

import {
  FULL_ACCESS,
  loadCalendarGrants,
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
 * What one member holds right now, read from the stored rows: the owner holds
 * everything, anyone else what `member_access` says (nothing stored reads as
 * "Básico"). The grants query only runs for a restricted member who does not
 * manage calendars.
 */
export async function resolveMemberContext(
  executor: Executor,
  organizationId: string,
  member: { id: string; role: string }
): Promise<SpaceContext> {
  const base = { organizationId, memberId: member.id }
  if (hasOwnerRole(member.role)) {
    return {
      ...base,
      isOwner: true,
      permissions: ALL_PERMISSIONS,
      calendarAccess: FULL_ACCESS,
    }
  }

  const [row] = await executor
    .select({
      permissions: memberAccess.permissions,
      calendarsRestricted: memberAccess.calendarsRestricted,
    })
    .from(memberAccess)
    .where(eq(memberAccess.memberId, member.id))
    .limit(1)
  return contextFromRow(executor, base, row)
}

async function contextFromRow(
  executor: Executor,
  base: { organizationId: string; memberId: string },
  row: { permissions: unknown; calendarsRestricted: boolean } | null | undefined
): Promise<SpaceContext> {
  const permissions = sanitizePermissions(row?.permissions)
  const restricted = row?.calendarsRestricted ?? false
  const needsGrants = restricted && !managesCalendars(permissions)
  const grants = needsGrants
    ? ((
        await loadCalendarGrants(executor, base.organizationId, [base.memberId])
      ).get(base.memberId) ?? {})
    : {}
  return {
    ...base,
    isOwner: false,
    permissions,
    calendarAccess: resolveCalendarAccess({
      isOwner: false,
      permissions,
      calendarAccess: { restricted, levels: grants },
    }),
  }
}

/**
 * Resolves the caller's membership in their active space. A session whose
 * active space is gone, or where they are no longer a member, is treated as
 * having none, so a stale session never acts on someone else's space.
 */
async function loadSpaceContext(
  userId: string,
  organizationId: string | null | undefined
): Promise<SpaceContext> {
  if (!organizationId) {
    throw new ApiError(400, "NO_ACTIVE_SPACE", "No active space")
  }

  const db = getDb()
  const [member] = await db
    .select({
      id: members.id,
      role: members.role,
      permissions: memberAccess.permissions,
      calendarsRestricted: memberAccess.calendarsRestricted,
    })
    .from(members)
    .leftJoin(memberAccess, eq(memberAccess.memberId, members.id))
    .where(
      and(
        eq(members.organizationId, organizationId),
        eq(members.userId, userId)
      )
    )
    .limit(1)

  if (!member) throw new ApiError(400, "NO_ACTIVE_SPACE", "No active space")

  if (hasOwnerRole(member.role)) {
    return {
      organizationId,
      memberId: member.id,
      isOwner: true,
      permissions: ALL_PERMISSIONS,
      calendarAccess: FULL_ACCESS,
    }
  }
  return contextFromRow(
    db,
    { organizationId, memberId: member.id },
    member.permissions === null
      ? null
      : {
          permissions: member.permissions,
          calendarsRestricted: member.calendarsRestricted ?? false,
        }
  )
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
