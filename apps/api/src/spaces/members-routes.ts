import { and, asc, desc, eq, gt } from "drizzle-orm"
import { Hono } from "hono"
import { z } from "zod"

import { actorOf } from "../audit/record"
import { getDb } from "../db"
import { invitations, members, users } from "../db/schema"
import { jsonBody } from "../http/validate"
import { requirePermission, type SpaceEnv } from "./context"
import { canSeeMemberEmails, visibleEmail } from "./member-emails"
import { changeMemberRole, removeMember } from "./member-changes"
import { hasOwnerRole } from "./permissions"
import { publishFromRequest, publishRevoke } from "../realtime/publish"
import { roleLabelFor } from "./queries"
import { loadRoles } from "./roles"

const roleBody = z.object({ role: z.string().trim().min(1).max(100) })

export const membersRoutes = new Hono<SpaceEnv>()
  .get("/", async (c) => {
    const { organizationId, memberId, permissions } = c.var.space
    const db = getDb()
    // Only people who manage members or invitations read real addresses.
    const reveal = canSeeMemberEmails(permissions)

    const [roles, memberRows, invitationRows] = await Promise.all([
      loadRoles(db, organizationId),
      db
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
        .orderBy(asc(members.createdAt)),
      db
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
        .orderBy(desc(invitations.createdAt)),
    ])

    return c.json({
      members: memberRows.map((member) => ({
        id: member.id,
        userId: member.userId,
        name: member.name,
        email: visibleEmail(member.email, {
          reveal,
          own: member.id === memberId,
        }),
        image: member.image,
        role: member.role,
        roleLabel: roleLabelFor(member.role, roles),
        isOwner: hasOwnerRole(member.role),
        isMe: member.id === memberId,
        createdAt: member.createdAt,
      })),
      invitations: invitationRows.map((invitation) => ({
        id: invitation.id,
        email: visibleEmail(invitation.email, { reveal }),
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
    await getDb().transaction((tx) =>
      changeMemberRole(tx, space, actorOf(c), c.req.param("memberId"), role)
    )

    // The role decides canEdit/canDelete in calendars and events too.
    void publishFromRequest(c, space.organizationId, [
      "space",
      "calendars",
      "events",
    ])

    return c.json({ ok: true })
  })

  .delete("/:memberId", async (c) => {
    const space = c.var.space
    requirePermission(space, { member: ["delete"] })

    const removed = await getDb().transaction((tx) =>
      removeMember(tx, space, actorOf(c), c.req.param("memberId"))
    )

    // Their private calendars went with them; their streams must end.
    void publishRevoke({
      spaceId: space.organizationId,
      userId: removed.userId,
    })
    void publishFromRequest(c, space.organizationId, [
      "space",
      "calendars",
      "events",
    ])

    return c.json({ ok: true })
  })
