import { and, asc, desc, eq, gt } from "drizzle-orm"
import { Hono } from "hono"
import { z } from "zod"

import { auth } from "../auth/server"
import { getDb } from "../db"
import { invitations, members, users } from "../db/schema"
import { ApiError } from "../http/errors"
import { jsonBody } from "../http/validate"
import { assertCanGrant, requirePermission, type SpaceEnv } from "./context"
import { hasOwnerRole } from "./permissions"
import { findSpaceMember, permissionsFor, roleLabelFor } from "./queries"
import { loadRoles } from "./roles"
import { OWNER_ROLE } from "./shared"

const roleBody = z.object({ role: z.string().trim().min(1).max(100) })

export const membersRoutes = new Hono<SpaceEnv>()
  .get("/", async (c) => {
    const { organizationId, memberId } = c.var.space
    const db = getDb()
    const roles = await loadRoles(db, organizationId)

    const memberRows = await db
      .select({
        id: members.id,
        userId: members.userId,
        role: members.role,
        createdAt: members.createdAt,
        name: users.name,
        email: users.email,
        image: users.image,
      })
      .from(members)
      .innerJoin(users, eq(users.id, members.userId))
      .where(eq(members.organizationId, organizationId))
      .orderBy(asc(members.createdAt))

    const invitationRows = await db
      .select({
        id: invitations.id,
        email: invitations.email,
        role: invitations.role,
        expiresAt: invitations.expiresAt,
        createdAt: invitations.createdAt,
        inviterName: users.name,
      })
      .from(invitations)
      .innerJoin(users, eq(users.id, invitations.inviterId))
      .where(
        and(
          eq(invitations.organizationId, organizationId),
          eq(invitations.status, "pending"),
          gt(invitations.expiresAt, new Date())
        )
      )
      .orderBy(desc(invitations.createdAt))

    return c.json({
      members: memberRows.map((member) => ({
        id: member.id,
        userId: member.userId,
        name: member.name,
        email: member.email,
        image: member.image,
        role: member.role,
        roleLabel: roleLabelFor(member.role, roles),
        isOwner: hasOwnerRole(member.role),
        isMe: member.id === memberId,
        createdAt: member.createdAt,
      })),
      invitations: invitationRows.map((invitation) => ({
        id: invitation.id,
        email: invitation.email,
        role: invitation.role ?? "",
        roleLabel: roleLabelFor(invitation.role, roles),
        inviterName: invitation.inviterName,
        expiresAt: invitation.expiresAt,
        createdAt: invitation.createdAt,
      })),
    })
  })

  .patch("/:memberId", jsonBody(roleBody), async (c) => {
    const space = c.var.space
    requirePermission(space, { member: ["update"] })

    const { role } = c.req.valid("json")
    const target = await findSpaceMember(
      space.organizationId,
      c.req.param("memberId")
    )
    if (!target) throw new ApiError(404, "NOT_FOUND", "Member not found")

    // Owner and self first: neither can be changed through this route.
    if (hasOwnerRole(target.role)) {
      throw new ApiError(
        403,
        "CANNOT_CHANGE_OWNER",
        "The owner's role is fixed"
      )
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

    const roles = await loadRoles(getDb(), space.organizationId)
    const next = roles.get(role)
    if (!next) throw new ApiError(404, "ROLE_NOT_FOUND", "Role not found")

    if (!space.isOwner) {
      // Neither hand out more than you hold, nor touch someone above you.
      assertCanGrant(space, next.permissions)
      assertCanGrant(space, permissionsFor(target.role, roles))
    }

    await auth.api.updateMemberRole({
      headers: c.req.raw.headers,
      body: {
        memberId: target.id,
        role,
        organizationId: space.organizationId,
      },
    })

    return c.json({ ok: true })
  })

  .delete("/:memberId", async (c) => {
    const space = c.var.space
    requirePermission(space, { member: ["delete"] })

    const target = await findSpaceMember(
      space.organizationId,
      c.req.param("memberId")
    )
    if (!target) throw new ApiError(404, "NOT_FOUND", "Member not found")

    if (hasOwnerRole(target.role)) {
      throw new ApiError(
        403,
        "CANNOT_CHANGE_OWNER",
        "The owner cannot be removed"
      )
    }
    // Leaving is `organization.leave`; removing yourself here is a mistake.
    if (target.id === space.memberId) {
      throw new ApiError(
        403,
        "CANNOT_REMOVE_SELF",
        "You cannot remove yourself; leave the space instead"
      )
    }

    if (!space.isOwner) {
      const roles = await loadRoles(getDb(), space.organizationId)
      assertCanGrant(space, permissionsFor(target.role, roles))
    }

    await auth.api.removeMember({
      headers: c.req.raw.headers,
      body: {
        memberIdOrEmail: target.id,
        organizationId: space.organizationId,
      },
    })

    return c.json({ ok: true })
  })
