import { and, eq } from "drizzle-orm"

import {
  actorOf,
  recordAudit,
  snapshotDelta,
  snapshotOf,
} from "../audit/record"
import type { AuditChange } from "../audit/shared"
import { deletePrivateCalendars } from "../calendar/db"
import {
  assertCanTouch,
  calendarAccessToWire,
  loadOneMemberAccess,
  planMemberAccess,
  resolveCalendarAccess,
  writeMemberAccess,
} from "../calendar/member-access"
import { isCalendarColor } from "../calendar/shared"
import { calendars, members, users } from "../db/schema"
import { ApiError } from "../http/errors"
import {
  requirePermission,
  resolveMemberContext,
  type SpaceContext,
} from "./context"
import { anyOf, repairActiveSpace, type Executor } from "./db"
import {
  accessCalendars,
  accessSnapshot,
  calendarAccessChange,
  type AuditedCalendar,
} from "./member-audit"
import { hasOwnerRole } from "./permissions"
import {
  diffPermissions,
  presetOf,
  type MemberAccess,
  type MemberCalendarAccess,
} from "./shared"

export type AuditActor = ReturnType<typeof actorOf>

/**
 * Locks the caller's and the target's membership rows (always in id order, so
 * two requests cannot deadlock). The caller then judges everything from what
 * is stored now, read AFTER the lock (see `resolveMemberContext`): the route's
 * earlier read may be stale, and an ownership transfer or an access change
 * that committed in between would otherwise let the write leave the space
 * ownerless, change an owner or run on old privileges. The person's name and
 * email come with the lock (`of members` locks only the membership rows).
 *
 * Every write of a member's access takes the member's row first, so it also
 * serializes saves of one member's access.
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
      name: users.name,
      email: users.email,
    })
    .from(members)
    .innerJoin(users, eq(users.id, members.userId))
    .where(
      and(
        eq(members.organizationId, space.organizationId),
        anyOf(members.id, [space.memberId, targetMemberId])
      )
    )
    .orderBy(members.id)
    .for("update", { of: members })

  const caller = rows.find((row) => row.id === space.memberId)
  if (!caller) throw new ApiError(400, "NO_ACTIVE_SPACE", "No active space")
  const target = rows.find((row) => row.id === targetMemberId)
  if (!target) throw new ApiError(404, "NOT_FOUND", "Member not found")

  return {
    caller,
    target,
    targetName: target.name ?? "",
    targetEmail: target.email ?? "",
  }
}

/** The shared calendars of a space, locked so none disappears mid-save. */
async function lockSharedCalendars(tx: Executor, organizationId: string) {
  const rows = await tx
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
    .orderBy(calendars.id)
    .for("share")
  return rows.map((row): AuditedCalendar => ({
    id: row.id,
    name: row.name,
    color: isCalendarColor(row.color) ? row.color : "blue",
    kind: row.kind,
  }))
}

/** What an access reaches today (a `calendar.*` permission reaches all). */
function reachOf(access: MemberAccess): MemberCalendarAccess {
  return calendarAccessToWire(
    resolveCalendarAccess({ isOwner: false, ...access })
  )
}

/**
 * Replaces another member's permissions and calendar access. The privilege
 * rule is judged as a diff against what is stored (see `planMemberAccess`),
 * under the locks above, and the change is audited in the same transaction.
 */
export async function changeMemberAccess(
  tx: Executor,
  space: SpaceContext,
  actor: AuditActor,
  targetMemberId: string,
  next: MemberAccess
) {
  const { caller, target, targetName } = await lockCallerAndTarget(
    tx,
    space,
    targetMemberId
  )
  // Independent reads, sent together (the connection runs them in order): the
  // caller's access now, the shared calendars (locked so none disappears
  // mid-save) and the target's stored access.
  const [fresh, shared, before] = await Promise.all([
    resolveMemberContext(tx, space.organizationId, caller),
    lockSharedCalendars(tx, space.organizationId),
    loadOneMemberAccess(tx, space.organizationId, targetMemberId),
  ])
  requirePermission(fresh, { member: ["update"] })

  if (target.id === space.memberId) {
    throw new ApiError(
      400,
      "CANNOT_EDIT_SELF",
      "You cannot change your own access"
    )
  }
  if (hasOwnerRole(target.role)) {
    throw new ApiError(
      400,
      "CANNOT_EDIT_OWNER",
      "The owner's access cannot be changed"
    )
  }

  const planned = planMemberAccess({
    actor: fresh,
    shared,
    before,
    next,
  })

  const beforeCalendars = reachOf(before)
  const afterCalendars = reachOf(planned)

  const changes: AuditChange[] = []
  const { added, removed } = diffPermissions(
    before.permissions,
    planned.permissions
  )
  if (added.length > 0 || removed.length > 0) {
    changes.push({ field: "permissions", added, removed })
  }
  const calendarChange = calendarAccessChange(
    shared,
    beforeCalendars,
    afterCalendars
  )
  if (calendarChange) changes.push(calendarChange)

  const delta = snapshotDelta(accessSnapshot(before), accessSnapshot(planned))
  if (!delta && changes.length === 0) {
    return {
      access: planned,
      changed: false,
      shared,
      targetUserId: target.userId,
    }
  }

  await writeMemberAccess(tx, space.organizationId, target.id, planned)
  await recordAudit(tx, {
    organizationId: space.organizationId,
    actor,
    action: "member.access",
    target: { id: target.userId, label: targetName },
    calendars: [
      ...(calendarChange && calendarChange.field === "calendarAccess"
        ? calendarChange.calendars.map(({ calendar }) => ({
            id: calendar.id,
            visibility: "space",
            ownerId: null,
          }))
        : []),
      // The snapshot holds every grant, so every one gates the entry.
      ...accessCalendars(beforeCalendars, afterCalendars),
    ],
    details: {
      changes,
      accessPreset: presetOf({
        permissions: planned.permissions,
        calendarAccess: afterCalendars,
      }),
    },
    snapshot: delta,
  })
  return {
    access: planned,
    changed: true,
    shared,
    targetUserId: target.userId,
  }
}

export async function removeMember(
  tx: Executor,
  space: SpaceContext,
  actor: AuditActor,
  targetMemberId: string
) {
  const { caller, target, targetName, targetEmail } = await lockCallerAndTarget(
    tx,
    space,
    targetMemberId
  )
  const [fresh, access] = await Promise.all([
    resolveMemberContext(tx, space.organizationId, caller),
    loadOneMemberAccess(tx, space.organizationId, targetMemberId),
  ])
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
  if (!fresh.isOwner) assertCanTouch(fresh, access)

  await tx.delete(members).where(eq(members.id, target.id))
  await deletePrivateCalendars(tx, space.organizationId, target.userId)
  // The removed person's sessions must not keep pointing at this space (the
  // fallback space is read now that the membership is gone).
  await repairActiveSpace(tx, space.organizationId, target.userId)
  await recordAudit(tx, {
    organizationId: space.organizationId,
    actor,
    action: "member.remove",
    target: { id: target.userId, label: targetName },
    // The snapshot holds the removed person's grants: they gate the entry.
    calendars: accessCalendars(access.calendarAccess),
    details: { accessPreset: presetOf(access) },
    // Enough to invite the person again and give them the same access.
    snapshot: {
      before: snapshotOf({
        id: target.id,
        userId: target.userId,
        role: target.role,
        createdAt: target.createdAt,
        user: { name: targetName, email: targetEmail },
        access: accessSnapshot(access),
      }),
    },
  })
  return { userId: target.userId }
}
