import { and, eq, or } from "drizzle-orm"

import { members, organizationRoles, organizations } from "../db/schema"
import { ApiError } from "../http/errors"
import { repairActiveSpace, type Executor } from "./db"
import { hasOwnerRole } from "./permissions"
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
    targetMemberId: string
    after: OwnershipAfter
  }
) {
  const { organizationId, currentUserId, targetMemberId, after } = input

  const locked = await tx
    .select({ id: members.id, userId: members.userId, role: members.role })
    .from(members)
    .where(
      and(
        eq(members.organizationId, organizationId),
        or(eq(members.userId, currentUserId), eq(members.id, targetMemberId))
      )
    )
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
    await repairActiveSpace(tx, organizationId, currentUserId)
  }
}

/**
 * Deletes a space with everything in it (members, invitations and roles
 * cascade) and moves any session that had it active to another space.
 */
export async function deleteSpace(tx: Executor, organizationId: string) {
  await tx.delete(organizations).where(eq(organizations.id, organizationId))
  await repairActiveSpace(tx, organizationId)
}
