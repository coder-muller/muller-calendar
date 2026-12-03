import { and, eq } from "drizzle-orm"
import { createMiddleware } from "hono/factory"

import { getDb } from "../db"
import { members } from "../db/schema"
import { ApiError } from "../http/errors"
import type { SessionEnv } from "../http/session"
import { hasOwnerRole, resolvePermissions } from "./permissions"
import { loadRoles } from "./roles"
import { canGrant, type RolePermissions } from "./shared"

export type SpaceContext = {
  organizationId: string
  memberId: string
  role: string
  isOwner: boolean
  permissions: RolePermissions
}

export type SpaceEnv = {
  Variables: SessionEnv["Variables"] & { space: SpaceContext }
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
    .select({ id: members.id, role: members.role })
    .from(members)
    .where(
      and(
        eq(members.organizationId, organizationId),
        eq(members.userId, userId)
      )
    )
    .limit(1)

  if (!member) throw new ApiError(400, "NO_ACTIVE_SPACE", "No active space")

  const isOwner = hasOwnerRole(member.role)
  // The owner holds everything, so its roles are never read.
  const stored = isOwner ? new Map() : await loadRoles(db, organizationId)
  const byKey = new Map(
    [...stored].map(([key, role]) => [key, role.permissions])
  )

  return {
    organizationId,
    memberId: member.id,
    role: member.role,
    isOwner,
    permissions: resolvePermissions(member.role, byKey),
  }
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
export function requirePermission(
  space: SpaceContext,
  request: RolePermissions
) {
  if (!canGrant(space.permissions, request)) {
    throw new ApiError(403, "FORBIDDEN", "You are not allowed to do this")
  }
}

export function requireOwner(space: SpaceContext) {
  if (!space.isOwner) {
    throw new ApiError(403, "FORBIDDEN", "Only the owner can do this")
  }
}

/**
 * The privilege rule: a non-owner can only hand out (or touch something that
 * holds) permissions that are a subset of their own. The owner holds all.
 */
export function assertCanGrant(space: SpaceContext, target: RolePermissions) {
  if (!canGrant(space.permissions, target)) {
    throw new ApiError(
      403,
      "ROLE_NOT_ASSIGNABLE",
      "You cannot grant permissions you do not have"
    )
  }
}
