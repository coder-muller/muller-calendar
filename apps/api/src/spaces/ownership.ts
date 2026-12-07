import { and, eq, or } from "drizzle-orm"

import { deletePrivateCalendars } from "../calendar/db"
import { recordAudit, snapshotOf } from "../audit/record"
import { members, organizationRoles, organizations, users } from "../db/schema"
import { ApiError } from "../http/errors"
import { findOldestSpaceId, repairActiveSpace, type Executor } from "./db"
import type { AuditActor } from "./member-changes"
import { hasOwnerRole } from "./permissions"
import { loadRoles, roleRefOf } from "./roles"
import { OWNER_ROLE } from "./shared"

export type OwnershipAfter = { type: "keep"; role: string } | { type: "leave" }

/**
 * Hands a space to another member inside the caller's transaction. Both
 * member rows are locked, so two transfers (or a transfer and a removal)
 * cannot interleave and leave the space with no owner or two.
 */
export async function transferOwnership(
  tx: Executor,
  input: {
    organizationId: string
    currentUserId: string
    /** Who is asking, for the audit log; the owner themselves in practice. */
    actor: AuditActor
    targetMemberId: string
    after: OwnershipAfter
  }
) {
  const { organizationId, currentUserId, actor, targetMemberId, after } = input

  const locked = await tx
    .select({
      id: members.id,
      userId: members.userId,
      role: members.role,
      createdAt: members.createdAt,
    })
    .from(members)
    .where(
      and(
        eq(members.organizationId, organizationId),
        or(eq(members.userId, currentUserId), eq(members.id, targetMemberId))
      )
    )
    // Same lock order as member changes, so they cannot deadlock.
    .orderBy(members.id)
    .for("update")

  const current = locked.find((row) => row.userId === currentUserId)
  if (!current || !hasOwnerRole(current.role)) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Only the owner can transfer the space"
    )
  }

  const target = locked.find((row) => row.id === targetMemberId)
  if (!target) throw new ApiError(404, "NOT_FOUND", "Member not found")
  if (target.userId === currentUserId) {
    throw new ApiError(
      400,
      "CANNOT_TRANSFER_TO_SELF",
      "Pick another member to receive the space"
    )
  }

  if (after.type === "keep") {
    if (after.role === OWNER_ROLE) {
      throw new ApiError(
        403,
        "ROLE_NOT_ASSIGNABLE",
        "The previous owner cannot keep the owner role"
      )
    }
    const [role] = await tx
      .select({ id: organizationRoles.id })
      .from(organizationRoles)
      .where(
        and(
          eq(organizationRoles.organizationId, organizationId),
          eq(organizationRoles.role, after.role)
        )
      )
      .limit(1)
      // Shared lock: a concurrent role delete waits for this transfer to commit.
      .for("share")
    if (!role) throw new ApiError(404, "ROLE_NOT_FOUND", "Role not found")
  }

  await tx
    .update(members)
    .set({ role: OWNER_ROLE })
    .where(eq(members.id, target.id))

  if (after.type === "keep") {
    await tx
      .update(members)
      .set({ role: after.role })
      .where(eq(members.id, current.id))
  } else {
    await tx.delete(members).where(eq(members.id, current.id))
    await deletePrivateCalendars(tx, organizationId, currentUserId)
    await repairActiveSpace(tx, organizationId, currentUserId)
  }

  const [person] = await tx
    .select({ name: users.name })
    .from(users)
    .where(eq(users.id, target.userId))
  const roles = await loadRoles(tx, organizationId)
  await recordAudit(tx, {
    organizationId,
    actor,
    action: "space.transfer",
    target: { id: target.userId, label: person?.name ?? "" },
    details:
      after.type === "keep"
        ? { role: roleRefOf(after.role, roles) }
        : { note: "left" },
    // The two roles that changed hands; a member who left is `removed`.
    snapshot: {
      before: {
        members: [
          { id: current.id, userId: current.userId, role: current.role },
          { id: target.id, userId: target.userId, role: target.role },
        ],
      },
      after: {
        members: [
          after.type === "keep"
            ? { id: current.id, userId: current.userId, role: after.role }
            : { id: current.id, userId: current.userId, removed: true },
          { id: target.id, userId: target.userId, role: OWNER_ROLE },
        ],
      },
    },
  })
  if (after.type === "leave") {
    await recordAudit(tx, {
      organizationId,
      actor,
      action: "member.leave",
      details: { role: roleRefOf(current.role, roles) },
      snapshot: { before: snapshotOf(current) },
    })
  }
}

/** Locks one membership row; undefined when the user is not in the space. */
async function lockMembership(
  tx: Executor,
  organizationId: string,
  userId: string
) {
  const [row] = await tx
    .select({
      id: members.id,
      userId: members.userId,
      role: members.role,
      createdAt: members.createdAt,
    })
    .from(members)
    .where(
      and(
        eq(members.organizationId, organizationId),
        eq(members.userId, userId)
      )
    )
    .for("update")
  return row
}

/**
 * Deletes a space after re-checking, under the membership lock, that the
 * caller still owns it: a transfer that committed since the route's first
 * read must not let the former owner delete the new owner's space.
 */
export async function deleteSpaceAsOwner(
  tx: Executor,
  organizationId: string,
  userId: string
) {
  const membership = await lockMembership(tx, organizationId, userId)
  if (!membership || !hasOwnerRole(membership.role)) {
    throw new ApiError(403, "FORBIDDEN", "Only the owner can do this")
  }
  await deleteSpace(tx, organizationId)
}

/**
 * Removes a non-owner's own membership and repairs every session of theirs
 * that had the space active. Returns the space they land in next.
 */
export async function leaveSpace(
  tx: Executor,
  organizationId: string,
  actor: AuditActor
) {
  const userId = actor.id
  const membership = await lockMembership(tx, organizationId, userId)
  if (!membership) {
    throw new ApiError(400, "NO_ACTIVE_SPACE", "No active space")
  }
  if (hasOwnerRole(membership.role)) {
    throw new ApiError(
      403,
      "OWNER_CANNOT_LEAVE",
      "Transfer the space before leaving it"
    )
  }

  await tx.delete(members).where(eq(members.id, membership.id))
  await deletePrivateCalendars(tx, organizationId, userId)
  await repairActiveSpace(tx, organizationId, userId)
  await recordAudit(tx, {
    organizationId,
    actor,
    action: "member.leave",
    details: {
      role: roleRefOf(membership.role, await loadRoles(tx, organizationId)),
    },
    snapshot: { before: snapshotOf(membership) },
  })
  return findOldestSpaceId(tx, userId)
}

/**
 * Deletes a space with everything in it (members, invitations and roles
 * cascade) and moves any session that had it active to another space.
 */
export async function deleteSpace(tx: Executor, organizationId: string) {
  await tx.delete(organizations).where(eq(organizations.id, organizationId))
  await repairActiveSpace(tx, organizationId)
}
