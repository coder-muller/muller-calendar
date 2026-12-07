import { and, eq, inArray } from "drizzle-orm"

import { deletePrivateCalendars } from "../calendar/db"
import { assertCanGrantCalendarAccess } from "../calendar/role-access"
import {
  actorOf,
  recordAudit,
  snapshotDelta,
  snapshotOf,
} from "../audit/record"
import { members, organizationRoles, users } from "../db/schema"
import { ApiError } from "../http/errors"
import { assertCanGrant, requirePermission, type SpaceContext } from "./context"
import { repairActiveSpace, type Executor } from "./db"
import { hasOwnerRole, resolvePermissions } from "./permissions"
import { permissionsFor, roleLabelFor } from "./queries"
import { loadRoles, roleRefOf } from "./roles"
import { OWNER_ROLE } from "./shared"

export type AuditActor = ReturnType<typeof actorOf>

/**
 * Locks the caller's and the target's membership rows (always in id order, so
 * two requests cannot deadlock) and judges everything from what is stored
 * now. The route's earlier read may be stale: an ownership transfer that
 * committed in between would otherwise let the write below leave the space
 * ownerless or change an owner.
 */
async function lockCallerAndTarget(
  tx: Executor,
  space: SpaceContext,
  targetMemberId: string
) {
  const rows = await tx
    .select({
      id: members.id,
      userId: members.userId,
      role: members.role,
      createdAt: members.createdAt,
    })
    .from(members)
    .where(
      and(
        eq(members.organizationId, space.organizationId),
        inArray(members.id, [space.memberId, targetMemberId])
      )
    )
    .orderBy(members.id)
    .for("update")

  const caller = rows.find((row) => row.id === space.memberId)
  if (!caller) throw new ApiError(400, "NO_ACTIVE_SPACE", "No active space")
  const target = rows.find((row) => row.id === targetMemberId)
  if (!target) throw new ApiError(404, "NOT_FOUND", "Member not found")

  const roles = await loadRoles(tx, space.organizationId)
  const isOwner = hasOwnerRole(caller.role)
  const fresh: SpaceContext = {
    ...space,
    role: caller.role,
    isOwner,
    permissions: resolvePermissions(
      caller.role,
      new Map([...roles].map(([key, stored]) => [key, stored.permissions]))
    ),
  }
  const [person] = await tx
    .select({ name: users.name, email: users.email })
    .from(users)
    .where(eq(users.id, target.userId))
  return {
    caller,
    target,
    targetName: person?.name ?? "",
    targetEmail: person?.email ?? "",
    roles,
    fresh,
  }
}

export async function changeMemberRole(
  tx: Executor,
  space: SpaceContext,
  actor: AuditActor,
  targetMemberId: string,
  role: string
) {
  const { target, targetName, roles, fresh } = await lockCallerAndTarget(
    tx,
    space,
    targetMemberId
  )
  requirePermission(fresh, { member: ["update"] })

  // Owner and self first: neither can be changed through this route.
  if (hasOwnerRole(target.role)) {
    throw new ApiError(403, "CANNOT_CHANGE_OWNER", "The owner's role is fixed")
  }
  if (target.id === space.memberId) {
    throw new ApiError(
      403,
      "CANNOT_CHANGE_SELF",
      "You cannot change your own role"
    )
  }
  // Only the transfer flow can make someone owner.
  if (role === OWNER_ROLE) {
    throw new ApiError(
      403,
      "ROLE_NOT_ASSIGNABLE",
      "The owner role is only given by transferring ownership"
    )
  }

  const next = roles.get(role)
  if (!next) throw new ApiError(404, "ROLE_NOT_FOUND", "Role not found")

  if (!fresh.isOwner) {
    // Neither hand out more than you hold, nor touch someone above you.
    assertCanGrant(fresh, next.permissions)
    assertCanGrant(fresh, permissionsFor(target.role, roles))
    await assertCanGrantCalendarAccess(tx, fresh, next.key)
    await assertCanGrantCalendarAccess(tx, fresh, target.role)
  }

  // Shared lock: a concurrent role delete waits for this change to commit and
  // then sees the member using the role.
  const locked = await tx
    .select({ id: organizationRoles.id })
    .from(organizationRoles)
    .where(eq(organizationRoles.id, next.id))
    .for("share")
  // Deleted between the read above and the lock.
  if (locked.length === 0) {
    throw new ApiError(404, "ROLE_NOT_FOUND", "Role not found")
  }

  await tx.update(members).set({ role }).where(eq(members.id, target.id))
  await recordAudit(tx, {
    organizationId: space.organizationId,
    actor,
    action: "member.update",
    target: { id: target.userId, label: targetName },
    details: {
      changes: [
        {
          field: "role",
          from: roleLabelFor(target.role, roles),
          to: next.label,
        },
      ],
    },
    snapshot: snapshotDelta({ role: target.role }, { role }),
  })
}

export async function removeMember(
  tx: Executor,
  space: SpaceContext,
  actor: AuditActor,
  targetMemberId: string
) {
  const { target, targetName, targetEmail, roles, fresh } =
    await lockCallerAndTarget(tx, space, targetMemberId)
  requirePermission(fresh, { member: ["delete"] })

  if (hasOwnerRole(target.role)) {
    throw new ApiError(
      403,
      "CANNOT_CHANGE_OWNER",
      "The owner cannot be removed"
    )
  }
  // Leaving is POST /api/spaces/leave; removing yourself here is a mistake.
  if (target.id === space.memberId) {
    throw new ApiError(
      403,
      "CANNOT_REMOVE_SELF",
      "You cannot remove yourself; leave the space instead"
    )
  }
  if (!fresh.isOwner) {
    assertCanGrant(fresh, permissionsFor(target.role, roles))
    await assertCanGrantCalendarAccess(tx, fresh, target.role)
  }

  await tx.delete(members).where(eq(members.id, target.id))
  await deletePrivateCalendars(tx, space.organizationId, target.userId)
  // The removed person's sessions must not keep pointing at this space.
  await repairActiveSpace(tx, space.organizationId, target.userId)
  await recordAudit(tx, {
    organizationId: space.organizationId,
    actor,
    action: "member.remove",
    target: { id: target.userId, label: targetName },
    details: { role: roleRefOf(target.role, roles) },
    // Enough to invite the person again with the same role.
    snapshot: {
      before: snapshotOf({
        id: target.id,
        userId: target.userId,
        role: target.role,
        createdAt: target.createdAt,
        user: { name: targetName, email: targetEmail },
      }),
    },
  })
  return { userId: target.userId }
}
