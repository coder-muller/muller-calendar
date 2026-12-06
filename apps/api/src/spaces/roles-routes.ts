import { and, asc, eq, gt } from "drizzle-orm"
import { Hono } from "hono"
import { z } from "zod"

import type { AuditChange } from "../audit/shared"
import { actorOf, recordAudit, snapshotDelta } from "../audit/record"
import { auth } from "../auth/server"
import { getDb } from "../db"
import {
  accessOfRole,
  applyCalendarAccess,
  assertCanGrantCalendarAccess,
  calendarAccessCovers,
  capLevel,
  levelOn,
  loadCalendarAccess,
  loadRoleCalendarData,
  planCalendarAccess,
  roleCalendarAccessOf,
  type CalendarAccess,
  type RoleCalendarData,
} from "../calendar/role-access"
import { CALENDAR_ACCESS_LEVELS, type CalendarColor } from "../calendar/shared"
import { isCalendarColor } from "../calendar/shared"
import {
  calendars,
  invitations,
  organizations,
  members,
  organizationRoles,
} from "../db/schema"
import { ApiError } from "../http/errors"
import { jsonBody } from "../http/validate"
import { publishFromRequest } from "../realtime/publish"
import {
  assertCanGrant,
  requirePermission,
  type SpaceContext,
  type SpaceEnv,
} from "./context"
import { OWNER_ROLE_LABEL } from "./shared"
import {
  hasOwnerRole,
  resolvePermissions,
  roleParts,
  sanitizePermissions,
} from "./permissions"
import type { Executor } from "./db"
import { snapshotCalendars } from "./role-audit"
import { generateRoleKey, normalizeRoleLabel } from "./role-key"
import {
  loadRoles,
  permissionEntries,
  roleSnapshot,
  roleSnapshotFrom,
  type RoleSet,
  type StoredRole,
} from "./roles"
import {
  ALL_PERMISSIONS,
  canGrant,
  OWNER_ROLE,
  PERMISSION_CATALOG,
  PERMISSION_RESOURCES,
  ROLE_LABEL_MAX,
  ROLE_LABEL_MIN,
  type RoleCalendarAccess,
  type RolePermissions,
} from "./shared"

const labelField = z.string().trim().min(ROLE_LABEL_MIN).max(ROLE_LABEL_MAX)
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

const ownerBody = z.object({ label: labelField })

const createBody = z.object({
  label: labelField,
  permissions: permissionsField,
  calendarAccess: calendarAccessField.optional(),
})

const updateBody = z
  .object({
    label: labelField.optional(),
    permissions: permissionsField.optional(),
    calendarAccess: calendarAccessField.optional(),
  })
  .refine(
    (value) =>
      value.label !== undefined ||
      value.permissions !== undefined ||
      value.calendarAccess !== undefined,
    {
      message: "Nothing to update",
    }
  )

type SharedCalendar = {
  id: string
  name: string
  color: CalendarColor
  kind: "standard" | "holidays"
}

/**
 * What the caller's roles can see of calendars, and what each role reaches:
 * the context every role response is built from.
 */
type CalendarContext = {
  actor: CalendarAccess
  /** The shared calendars the caller sees: standard ones, then holidays. */
  visible: SharedCalendar[]
  visibleIds: ReadonlySet<string>
  data: RoleCalendarData
}

async function loadCalendarContext(
  space: SpaceContext,
  db: Executor = getDb()
): Promise<CalendarContext> {
  const [actor, rows, data] = await Promise.all([
    loadCalendarAccess(db, space),
    db
      .select({
        id: calendars.id,
        name: calendars.name,
        color: calendars.color,
        kind: calendars.kind,
      })
      .from(calendars)
      .where(
        and(
          eq(calendars.organizationId, space.organizationId),
          eq(calendars.visibility, "space")
        )
      )
      .orderBy(asc(calendars.createdAt), asc(calendars.id)),
    loadRoleCalendarData(db, space.organizationId),
  ])

  const shared = rows
    .filter((row) => actor.full || actor.levels.has(row.id))
    .map((row): SharedCalendar => ({
      id: row.id,
      name: row.name,
      color: isCalendarColor(row.color) ? row.color : "blue",
      kind: row.kind === "holidays" ? "holidays" : "standard",
    }))
  const visible = [
    ...shared.filter((row) => row.kind === "standard"),
    ...shared.filter((row) => row.kind === "holidays"),
  ]
  return {
    actor,
    visible,
    visibleIds: new Set(visible.map((row) => row.id)),
    data,
  }
}

function summarize(
  role: StoredRole,
  space: SpaceContext,
  memberCounts: ReadonlyMap<string, number>,
  calendarContext: CalendarContext
) {
  const { actor, data, visibleIds } = calendarContext
  return {
    id: role.id,
    role: role.key,
    label: role.label,
    permissions: role.permissions,
    isOwner: false,
    memberCount: memberCounts.get(role.key) ?? 0,
    calendarAccess: roleCalendarAccessOf(role, data, visibleIds),
    // The owner can hand out anything; others only what they hold, calendar
    // access included.
    assignable:
      space.isOwner ||
      (canGrant(space.permissions, role.permissions) &&
        calendarAccessCovers(actor, accessOfRole(role.key, role, data))),
  }
}

async function countMembersByRole(organizationId: string) {
  const rows = await getDb()
    .select({ role: members.role })
    .from(members)
    .where(eq(members.organizationId, organizationId))

  const counts = new Map<string, number>()
  for (const row of rows) {
    for (const key of roleParts(row.role)) {
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
  }
  return counts
}

/**
 * What a role save changed in calendar access, as the audit log lists it:
 * only the calendars whose level moved (unrestricted reads as full access).
 * Null when nothing did.
 */
function calendarAccessChange(
  shared: readonly SharedCalendar[],
  before: RoleCalendarAccess,
  after: RoleCalendarAccess
): AuditChange | null {
  const levelOf = (access: RoleCalendarAccess, calendar: SharedCalendar) =>
    access.restricted
      ? (access.levels[calendar.id] ?? "hidden")
      : capLevel(calendar.kind, "write")

  const moved = shared.flatMap((calendar) => {
    const from = levelOf(before, calendar)
    const to = levelOf(after, calendar)
    return from === to
      ? []
      : [
          {
            calendar: {
              id: calendar.id,
              name: calendar.name,
              color: calendar.color,
            },
            from,
            to,
          },
        ]
  })
  if (before.restricted === after.restricted && moved.length === 0) return null
  return {
    field: "calendarAccess",
    from: before.restricted ? "restricted" : "all",
    to: after.restricted ? "restricted" : "all",
    calendars: moved,
  }
}

/**
 * A role entry names the calendars whose access moved, so it reads only for
 * someone who reaches all of them, like any other calendar entry.
 */
function accessCalendars(changes: readonly AuditChange[]) {
  return changes.flatMap((change) =>
    change.field === "calendarAccess"
      ? change.calendars.map(({ calendar }) => ({
          id: calendar.id,
          visibility: "space",
          ownerId: null,
        }))
      : []
  )
}

function requireAnyPermission(space: SpaceContext) {
  // The picker for invites and role changes needs the list too, not only the
  // roles screen.
  const allowed = [
    { ac: ["read"] },
    { invitation: ["create"] },
    { member: ["update"] },
  ] satisfies RolePermissions[]
  if (!allowed.some((request) => canGrant(space.permissions, request))) {
    throw new ApiError(403, "FORBIDDEN", "You are not allowed to do this")
  }
}

function assertLabelFree(roles: RoleSet, label: string, ignoreKey?: string) {
  const wanted = normalizeRoleLabel(label)
  const taken =
    (ignoreKey !== OWNER_ROLE &&
      wanted === normalizeRoleLabel(roles.ownerLabel ?? OWNER_ROLE_LABEL)) ||
    [...roles.values()].some(
      (role) =>
        role.key !== ignoreKey && normalizeRoleLabel(role.label) === wanted
    )
  if (taken) {
    throw new ApiError(409, "ROLE_LABEL_TAKEN", "A role with this name exists")
  }
}

/**
 * Locks the caller's membership row, then the space's role rows, and judges
 * the caller from what is stored now, with the roles as they are now. The route's earlier read may be stale: a
 * role change or ownership transfer that committed since must not let this
 * write go through on old privileges.
 */
async function lockCaller(tx: Executor, space: SpaceContext) {
  const [caller] = await tx
    .select({ role: members.role })
    .from(members)
    .where(
      and(
        eq(members.id, space.memberId),
        eq(members.organizationId, space.organizationId)
      )
    )
    .for("update")
  if (!caller) throw new ApiError(400, "NO_ACTIVE_SPACE", "No active space")

  // Then every role row of the space, so the privilege checks, the audit
  // before-snapshot and the label-uniqueness check all read locked, fresh
  // roles, and two role writes in one space run one after the other. Member
  // rows come first, as in member-changes.ts (which then takes shared locks
  // on role rows), so the lock order is the same everywhere.
  await tx
    .select({ id: organizationRoles.id })
    .from(organizationRoles)
    .where(eq(organizationRoles.organizationId, space.organizationId))
    .orderBy(organizationRoles.id)
    .for("update")

  const roles = await loadRoles(tx, space.organizationId)
  const fresh: SpaceContext = {
    ...space,
    role: caller.role,
    isOwner: hasOwnerRole(caller.role),
    permissions: resolvePermissions(
      caller.role,
      new Map([...roles].map(([key, stored]) => [key, stored.permissions]))
    ),
  }
  return { fresh, roles }
}

function ownerEntry(label: string, memberCount: number) {
  return {
    id: null,
    role: OWNER_ROLE,
    label,
    permissions: ALL_PERMISSIONS,
    isOwner: true,
    memberCount,
    // Nobody receives the owner role except through the transfer flow.
    assignable: false,
    calendarAccess: { restricted: false, levels: {} },
  }
}

export const rolesRoutes = new Hono<SpaceEnv>()
  .get("/", async (c) => {
    const space = c.var.space
    requireAnyPermission(space)

    const [roles, counts, calendarContext] = await Promise.all([
      loadRoles(getDb(), space.organizationId),
      countMembersByRole(space.organizationId),
      loadCalendarContext(space),
    ])

    return c.json({
      roles: [
        ownerEntry(roles.ownerLabel, counts.get(OWNER_ROLE) ?? 0),
        ...[...roles.values()]
          .toSorted((a, b) => a.label.localeCompare(b.label, "pt-BR"))
          .map((role) => summarize(role, space, counts, calendarContext)),
      ],
      catalog: PERMISSION_CATALOG,
      // The caller's own reach, so the web need not re-derive it from roles.
      calendarAccessFull: calendarContext.actor.full,
      calendars: calendarContext.visible.map((calendar) => ({
        id: calendar.id,
        name: calendar.name,
        color: calendar.color,
        kind: calendar.kind,
        myAccess: capLevel(
          calendar.kind,
          levelOn(calendarContext.actor, calendar.id) ?? "read"
        ),
      })),
    })
  })

  .post("/", jsonBody(createBody), async (c) => {
    const space = c.var.space
    requirePermission(space, { ac: ["create"] })

    const { label } = c.req.valid("json")
    const permissions = sanitizePermissions(c.req.valid("json").permissions)
    if (!space.isOwner) assertCanGrant(space, permissions)

    const roles = await loadRoles(getDb(), space.organizationId)
    assertLabelFree(roles, label)

    // Judged before anything is created. Left out means "not restricted",
    // which only someone who reaches every calendar may hand out.
    const calendarContext = await loadCalendarContext(space)
    const plan = planCalendarAccess({
      actor: calendarContext.actor,
      visible: calendarContext.visible,
      next: c.req.valid("json").calendarAccess ?? {
        restricted: false,
        levels: {},
      },
      currentlyRestricted: true,
    })

    const key = generateRoleKey(label)
    // better-auth enforces the per-space role limit and re-checks ac:create.
    await auth.api.createOrgRole({
      headers: c.req.raw.headers,
      body: {
        organizationId: space.organizationId,
        role: key,
        permission: permissions,
        additionalFields: { label },
      },
    })

    const created = (await loadRoles(getDb(), space.organizationId)).get(key)
    if (!created) throw new Error("Role was not created")

    // The role exists only now; if its restriction cannot be written it must
    // not survive unrestricted (fail-open), so it is removed again.
    if (plan.restricted) {
      try {
        await getDb().transaction((tx) =>
          applyCalendarAccess(tx, space.organizationId, created.id, plan)
        )
      } catch (error) {
        await getDb()
          .delete(organizationRoles)
          .where(
            and(
              eq(organizationRoles.id, created.id),
              eq(organizationRoles.organizationId, space.organizationId)
            )
          )
        throw error
      }
    }

    const access = calendarAccessChange(
      calendarContext.visible,
      { restricted: false, levels: {} },
      { restricted: plan.restricted, levels: Object.fromEntries(plan.grants) }
    )
    const createdChanges: AuditChange[] = [
      {
        field: "permissions",
        added: permissionEntries(created.permissions),
        removed: [],
      },
      ...(access ? [access] : []),
    ]
    await recordAudit(getDb(), {
      organizationId: space.organizationId,
      actor: actorOf(c),
      action: "role.create",
      target: { id: created.id, label: created.label },
      calendars: accessCalendars(createdChanges),
      details: { changes: createdChanges },
      snapshot: {
        after: roleSnapshot(created, {
          restricted: plan.restricted,
          levels: plan.grants,
        }),
      },
    })

    void publishFromRequest(c, space.organizationId, [
      "space",
      "calendars",
      "events",
    ])

    return c.json({
      role: summarize(
        created,
        space,
        new Map(),
        await loadCalendarContext(space)
      ),
    })
  })

  // Before "/:id": the owner has no stored role, only a name the space picks.
  .patch("/owner", jsonBody(ownerBody), async (c) => {
    const space = c.var.space
    if (!space.isOwner) {
      throw new ApiError(403, "FORBIDDEN", "You are not allowed to do this")
    }

    const { label } = c.req.valid("json")
    const db = getDb()
    const roles = await loadRoles(db, space.organizationId)
    assertLabelFree(roles, label, OWNER_ROLE)

    const before = roles.ownerLabel
    // The default name is stored as null, so it keeps following the default.
    const stored = label === OWNER_ROLE_LABEL ? null : label
    await db.transaction(async (tx) => {
      await tx
        .update(organizations)
        .set({ ownerRoleLabel: stored })
        .where(eq(organizations.id, space.organizationId))
      if (label !== before) {
        await recordAudit(tx, {
          organizationId: space.organizationId,
          actor: actorOf(c),
          action: "role.update",
          target: { id: OWNER_ROLE, label },
          details: { changes: [{ field: "label", from: before, to: label }] },
          snapshot: snapshotDelta({ label: before }, { label }),
        })
      }
    })

    void publishFromRequest(c, space.organizationId, ["space"])
    const counts = await countMembersByRole(space.organizationId)
    return c.json({ role: ownerEntry(label, counts.get(OWNER_ROLE) ?? 0) })
  })

  .patch("/:id", jsonBody(updateBody), async (c) => {
    const space = c.var.space
    requirePermission(space, { ac: ["update"] })

    const body = c.req.valid("json")
    const roleId = c.req.param("id")
    const nextPermissions =
      body.permissions === undefined
        ? undefined
        : sanitizePermissions(body.permissions)

    // One transaction: the privilege checks, the access rows, the role row and
    // the audit entry commit together or not at all, judged under a lock on
    // the caller's membership and the role row.
    const saved = await getDb().transaction(async (tx) => {
      const { fresh, roles } = await lockCaller(tx, space)
      requirePermission(fresh, { ac: ["update"] })

      const [locked] = await tx
        .select({ id: organizationRoles.id })
        .from(organizationRoles)
        .where(
          and(
            eq(organizationRoles.id, roleId),
            eq(organizationRoles.organizationId, space.organizationId)
          )
        )
        .for("update")
      const role = locked
        ? [...roles.values()].find((item) => item.id === roleId)
        : undefined
      if (!role) throw new ApiError(404, "NOT_FOUND", "Role not found")

      if (!fresh.isOwner) {
        // Editing a role above you, or raising one past your own level, would
        // be a way around the privilege rule.
        assertCanGrant(fresh, role.permissions)
        if (nextPermissions) assertCanGrant(fresh, nextPermissions)
        // A role reaching calendars you cannot is above you too.
        await assertCanGrantCalendarAccess(tx, fresh, role.key)
      }
      if (body.label !== undefined) {
        assertLabelFree(roles, body.label, role.key)
      }

      const before = await loadCalendarContext(fresh, tx)
      const plan = body.calendarAccess
        ? planCalendarAccess({
            actor: before.actor,
            visible: before.visible,
            next: body.calendarAccess,
            currentlyRestricted: before.data.restrictedRoleIds.has(role.id),
          })
        : undefined
      if (plan) {
        await applyCalendarAccess(tx, space.organizationId, role.id, plan)
      }

      // The key is never sent: renaming it would orphan the members using it.
      // This is the row better-auth's update-role writes, kept in the
      // transaction instead of a separate call.
      if (nextPermissions || body.label !== undefined) {
        await tx
          .update(organizationRoles)
          .set({
            ...(nextPermissions
              ? { permission: JSON.stringify(nextPermissions) }
              : {}),
            ...(body.label === undefined ? {} : { label: body.label }),
            updatedAt: new Date(),
          })
          .where(eq(organizationRoles.id, role.id))
      }

      const updated = (await loadRoles(tx, space.organizationId)).get(role.key)
      if (!updated) throw new Error("Role disappeared after update")

      const changes: AuditChange[] = []
      if (updated.label !== role.label) {
        changes.push({ field: "label", from: role.label, to: updated.label })
      }
      const wasGranted = permissionEntries(role.permissions)
      const nowGranted = permissionEntries(updated.permissions)
      const added = nowGranted.filter((entry) => !wasGranted.includes(entry))
      const removed = wasGranted.filter((entry) => !nowGranted.includes(entry))
      if (added.length > 0 || removed.length > 0) {
        changes.push({ field: "permissions", added, removed })
      }
      // Read once, whole (not only what the caller sees): the snapshot must
      // hold every grant to recreate the role.
      const afterData = plan
        ? await loadRoleCalendarData(tx, space.organizationId, [role.id])
        : before.data
      if (plan) {
        const access = calendarAccessChange(
          before.visible,
          roleCalendarAccessOf(role, before.data, before.visibleIds),
          roleCalendarAccessOf(role, afterData, before.visibleIds)
        )
        if (access) changes.push(access)
      }
      if (changes.length > 0) {
        await recordAudit(tx, {
          organizationId: space.organizationId,
          actor: actorOf(c),
          action: "role.update",
          target: { id: role.id, label: updated.label },
          // The snapshot holds every grant, so every one gates the entry.
          calendars: [
            ...accessCalendars(changes),
            ...snapshotCalendars(role.id, before.data, afterData),
          ],
          details: { changes },
          snapshot: snapshotDelta(
            roleSnapshotFrom(role, before.data),
            roleSnapshotFrom(updated, afterData)
          ),
        })
      }
      return updated
    })

    // Permissions decide canEdit/canDelete in calendars and events too.
    void publishFromRequest(c, space.organizationId, [
      "space",
      "calendars",
      "events",
    ])
    const [counts, calendarContext] = await Promise.all([
      countMembersByRole(space.organizationId),
      loadCalendarContext(space),
    ])
    return c.json({ role: summarize(saved, space, counts, calendarContext) })
  })

  .delete("/:id", async (c) => {
    const space = c.var.space
    requirePermission(space, { ac: ["delete"] })

    // One transaction under row locks (the caller's membership, then the
    // role): privileges are judged from stored state, the in-use count and the
    // delete see the same state, and a member being moved to this role (which
    // takes a shared lock on the role row) either commits first or waits.
    const roleId = c.req.param("id")
    await getDb().transaction(async (tx) => {
      const { fresh, roles } = await lockCaller(tx, space)
      requirePermission(fresh, { ac: ["delete"] })

      const [locked] = await tx
        .select({ id: organizationRoles.id })
        .from(organizationRoles)
        .where(
          and(
            eq(organizationRoles.id, roleId),
            eq(organizationRoles.organizationId, space.organizationId)
          )
        )
        .for("update")
      const role = locked
        ? [...roles.values()].find((item) => item.id === roleId)
        : undefined
      if (!role) throw new ApiError(404, "NOT_FOUND", "Role not found")

      if (!fresh.isOwner) {
        assertCanGrant(fresh, role.permissions)
        await assertCanGrantCalendarAccess(tx, fresh, role.key)
      }

      const [memberRows, pending] = await Promise.all([
        tx
          .select({ role: members.role })
          .from(members)
          .where(eq(members.organizationId, space.organizationId)),
        tx
          .select({ role: invitations.role })
          .from(invitations)
          .where(
            and(
              eq(invitations.organizationId, space.organizationId),
              eq(invitations.status, "pending"),
              gt(invitations.expiresAt, new Date())
            )
          ),
      ])
      const inUse = [...memberRows, ...pending].some((row) =>
        roleParts(row.role ?? "").includes(role.key)
      )
      if (inUse) {
        throw new ApiError(
          409,
          "ROLE_IN_USE",
          "Move members and invitations to another role first"
        )
      }

      // Read before the delete: the access rows cascade away with the role.
      const access = await loadRoleCalendarData(tx, space.organizationId, [
        role.id,
      ])
      await tx
        .delete(organizationRoles)
        .where(eq(organizationRoles.id, role.id))
      await recordAudit(tx, {
        organizationId: space.organizationId,
        actor: actorOf(c),
        action: "role.delete",
        target: { id: role.id, label: role.label },
        calendars: snapshotCalendars(role.id, access),
        snapshot: { before: roleSnapshotFrom(role, access) },
      })
    })

    void publishFromRequest(c, space.organizationId, ["space"])
    return c.json({ ok: true })
  })
