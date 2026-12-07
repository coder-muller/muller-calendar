import { and, asc, desc, eq, gt } from "drizzle-orm"
import { Hono } from "hono"
import { z } from "zod"

import { actorOf } from "../audit/record"
import {
  BASIC_ACCESS,
  levelOn,
  loadMemberAccess,
  type CalendarAccess,
} from "../calendar/member-access"
import {
  CALENDAR_ACCESS_LEVELS,
  isCalendarColor,
  type CalendarColor,
} from "../calendar/shared"
import { getDb } from "../db"
import { calendars, invitations, members, users } from "../db/schema"
import { jsonBody } from "../http/validate"
import { publishFromRequest, publishRevoke } from "../realtime/publish"
import { requirePermission, type SpaceEnv } from "./context"
import { loadOwnerLabel } from "./db"
import { changeMemberAccess, removeMember } from "./member-changes"
import { canSeeMemberEmails, visibleEmail } from "./member-emails"
import { hasOwnerRole } from "./permissions"
import {
  ACCESS_PRESETS,
  canGrant,
  isAccessPreset,
  PERMISSION_RESOURCES,
  sanitizePermissions,
  type MemberAccess,
} from "./shared"

/** The catalog has a handful of resources; anything beyond is noise to drop. */
const MAX_PERMISSION_RESOURCES = PERMISSION_RESOURCES.length
const permissionsField = z
  .record(z.string().max(50), z.array(z.string().max(50)).max(20))
  .refine((value) => Object.keys(value).length <= MAX_PERMISSION_RESOURCES, {
    message: `At most ${MAX_PERMISSION_RESOURCES} resources`,
  })

/** Shared calendars are capped per space; one more key is tolerated as noise. */
const MAX_CALENDAR_ACCESS_KEYS = 101
const calendarAccessField = z.object({
  restricted: z.boolean(),
  levels: z
    .record(z.string().max(64), z.enum(CALENDAR_ACCESS_LEVELS))
    .refine((value) => Object.keys(value).length <= MAX_CALENDAR_ACCESS_KEYS, {
      message: `At most ${MAX_CALENDAR_ACCESS_KEYS} calendars`,
    }),
})

const accessBody = z.object({
  permissions: permissionsField,
  calendarAccess: calendarAccessField,
})

type SharedCalendar = {
  id: string
  name: string
  color: CalendarColor
  kind: "standard" | "holidays"
}

/** The shared calendars the caller reaches: standard ones, then holidays. */
async function loadVisibleCalendars(
  organizationId: string,
  access: CalendarAccess
) {
  const rows = await getDb()
    .select({
      id: calendars.id,
      name: calendars.name,
      color: calendars.color,
      kind: calendars.kind,
    })
    .from(calendars)
    .where(
      and(
        eq(calendars.organizationId, organizationId),
        eq(calendars.visibility, "space")
      )
    )
    .orderBy(asc(calendars.createdAt), asc(calendars.id))

  const shared = rows
    .filter((row) => levelOn(access, row.id) !== undefined)
    .map((row): SharedCalendar => ({
      id: row.id,
      name: row.name,
      color: isCalendarColor(row.color) ? row.color : "blue",
      kind: row.kind === "holidays" ? "holidays" : "standard",
    }))
  return [
    ...shared.filter((row) => row.kind === "standard"),
    ...shared.filter((row) => row.kind === "holidays"),
  ]
}

/**
 * An access as the viewer reads it: grants on calendars the viewer cannot see
 * are left out (the editor never shows them and a save keeps them as they are).
 */
function viewOf(access: MemberAccess, visibleIds: ReadonlySet<string>) {
  return {
    permissions: access.permissions,
    calendarAccess: {
      restricted: access.calendarAccess.restricted,
      levels: Object.fromEntries(
        Object.entries(access.calendarAccess.levels).filter(([id]) =>
          visibleIds.has(id)
        )
      ),
    },
  }
}

export const membersRoutes = new Hono<SpaceEnv>()
  .get("/", async (c) => {
    const space = c.var.space
    const { organizationId, memberId, permissions } = space
    const db = getDb()
    // Only people who manage members or invitations read real addresses.
    const reveal = canSeeMemberEmails(permissions)
    // Whoever may change access reads everyone's; the rest only their own.
    const readsAll = canGrant(permissions, { member: ["update"] })

    const [ownerLabel, shared, memberRows, invitationRows, stored] =
      await Promise.all([
        loadOwnerLabel(db, organizationId),
        loadVisibleCalendars(organizationId, space.calendarAccess),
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
            accessPreset: invitations.accessPreset,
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
        // Everyone's access for those who may change it, else only their own.
        loadMemberAccess(db, organizationId, readsAll ? undefined : [memberId]),
      ])
    const visibleIds = new Set(shared.map((calendar) => calendar.id))

    const accessOf = (member: { id: string; role: string }) => {
      if (!readsAll && member.id !== memberId) return null
      // The owner holds everything and has no stored row.
      if (hasOwnerRole(member.role)) return ACCESS_PRESETS.full
      return viewOf(stored.get(member.id) ?? BASIC_ACCESS, visibleIds)
    }

    return c.json({
      ownerLabel,
      calendars: shared,
      members: memberRows.map((member) => ({
        id: member.id,
        userId: member.userId,
        name: member.name,
        email: visibleEmail(member.email, {
          reveal,
          own: member.id === memberId,
        }),
        image: member.image,
        isOwner: hasOwnerRole(member.role),
        isMe: member.id === memberId,
        createdAt: member.createdAt,
        access: accessOf(member),
      })),
      invitations: invitationRows.map((invitation) => ({
        id: invitation.id,
        email: visibleEmail(invitation.email, { reveal }),
        preset: isAccessPreset(invitation.accessPreset)
          ? invitation.accessPreset
          : "basic",
        inviterName: invitation.inviterName,
        expiresAt: invitation.expiresAt,
        createdAt: invitation.createdAt,
      })),
    })
  })

  .put("/:memberId/access", jsonBody(accessBody), async (c) => {
    const space = c.var.space
    requirePermission(space, { member: ["update"] })

    const body = c.req.valid("json")
    const saved = await getDb().transaction((tx) =>
      changeMemberAccess(tx, space, actorOf(c), c.req.param("memberId"), {
        // Unknown keys are dropped here.
        permissions: sanitizePermissions(body.permissions),
        calendarAccess: body.calendarAccess,
      })
    )

    // Permissions and calendar reach decide canEdit/canDelete in calendars and
    // events too, and which calendars the member sees at all.
    if (saved.changed) {
      void publishFromRequest(c, space.organizationId, [
        "space",
        "calendars",
        "events",
      ])
    }

    const visible = await loadVisibleCalendars(
      space.organizationId,
      space.calendarAccess
    )
    return c.json({
      access: viewOf(saved.access, new Set(visible.map((item) => item.id))),
    })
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
