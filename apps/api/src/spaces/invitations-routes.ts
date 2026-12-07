import { and, eq, gt, inArray } from "drizzle-orm"
import { isAPIError } from "better-auth/api"
import { Hono } from "hono"
import { z } from "zod"

import {
  actorOf,
  recordAudit,
  snapshotDelta,
  snapshotOf,
} from "../audit/record"
import { auth } from "../auth/server"
import { getDb } from "../db"
import { invitations, members, users } from "../db/schema"
import { ApiError } from "../http/errors"
import { jsonBody } from "../http/validate"
import { publishFromRequest } from "../realtime/publish"
import { lockBucket, recordSends, refundSends, sendTimes } from "../send-events"
import { assertCanGrantCalendarAccess } from "../calendar/role-access"
import { assertCanGrant, requirePermission, type SpaceEnv } from "./context"
import {
  INVITE_EMAILS_PER_USER_WINDOW,
  INVITE_WINDOW_SECONDS,
  inviteLimitRetryAfter,
  isValidEmail,
  normalizeEmails,
  remainingInviteEmails,
  remainingUserInviteEmails,
  resendBlock,
  type InviteStatus,
} from "./invitations"
import { permissionsFor, findPendingInvitation } from "./queries"
import { loadRoles, roleRefOf } from "./roles"
import { MAX_INVITE_EMAILS, OWNER_ROLE } from "./shared"

const inviteBody = z.object({
  emails: z.array(z.string().max(320)).min(1).max(MAX_INVITE_EMAILS),
  role: z.string().trim().min(1).max(100),
})

type InviteResult = {
  email: string
  status: InviteStatus
  invitationId?: string
}

type InviteOutcome = InviteResult & { snapshot?: Record<string, unknown> }

/** What recreates an invitation: never its link or any token. */
function invitationSnapshot(row: {
  id: string
  email: string
  role?: string | null
  status?: string
  expiresAt: Date | string
  createdAt?: Date | string
  inviterId: string
}) {
  return snapshotOf({
    id: row.id,
    email: row.email,
    role: row.role,
    status: row.status,
    expiresAt: row.expiresAt,
    createdAt: row.createdAt,
    inviterId: row.inviterId,
  })
}

const spaceBucket = (organizationId: string) => `invite-space:${organizationId}`
const userBucket = (userId: string) => `invite-user:${userId}`
const invitationBucket = (invitationId: string) => `invite:${invitationId}`
const windowStart = (now: Date) =>
  new Date(now.getTime() - INVITE_WINDOW_SECONDS * 1000)

function limitError(
  blocked: {
    code: "COOLDOWN" | "INVITE_LIMIT"
    retryAfter: number
    scope?: "space" | "user"
  },
  extra: Record<string, unknown> = {}
) {
  return new ApiError(
    429,
    blocked.code,
    blocked.code === "COOLDOWN"
      ? "Wait before sending this invitation again"
      : blocked.scope === "user"
        ? "You reached your daily invitation email limit"
        : "This space reached its daily invitation email limit",
    { retryAfter: blocked.retryAfter, ...extra }
  )
}

export const invitationsRoutes = new Hono<SpaceEnv>()
  .post("/", jsonBody(inviteBody), async (c) => {
    const space = c.var.space
    requirePermission(space, { invitation: ["create"] })

    const { emails, role } = c.req.valid("json")
    if (role === OWNER_ROLE) {
      throw new ApiError(
        403,
        "ROLE_NOT_ASSIGNABLE",
        "The owner role is only given by transferring ownership"
      )
    }

    const db = getDb()
    const userId = c.var.user.id
    const roles = await loadRoles(db, space.organizationId)
    const target = roles.get(role)
    if (!target) throw new ApiError(404, "ROLE_NOT_FOUND", "Role not found")
    if (!space.isOwner) {
      assertCanGrant(space, target.permissions)
      await assertCanGrantCalendarAccess(db, space, target.key)
    }

    const normalized = normalizeEmails(emails)
    const valid = normalized.filter(isValidEmail)

    // Two queries cover the whole batch: who is already in, who is pending.
    const [memberRows, pendingRows] =
      valid.length === 0
        ? [[], []]
        : await Promise.all([
            db
              .select({ email: users.email })
              .from(members)
              .innerJoin(users, eq(users.id, members.userId))
              .where(
                and(
                  eq(members.organizationId, space.organizationId),
                  inArray(users.email, valid)
                )
              ),
            db
              .select({ id: invitations.id, email: invitations.email })
              .from(invitations)
              .where(
                and(
                  eq(invitations.organizationId, space.organizationId),
                  eq(invitations.status, "pending"),
                  gt(invitations.expiresAt, new Date()),
                  inArray(invitations.email, valid)
                )
              ),
          ])

    const memberEmails = new Set(memberRows.map((row) => row.email))
    const pendingByEmail = new Map(
      pendingRows.map((row) => [row.email, row.id])
    )

    const toInvite = normalized.filter(
      (email) =>
        isValidEmail(email) &&
        !memberEmails.has(email) &&
        !pendingByEmail.has(email)
    )

    // Reserve the space's daily email budget up front (all or nothing), so
    // concurrent batches cannot jointly exceed it. Emails that never leave
    // give their slot back below.
    const now = new Date()
    // The sender's own daily budget (across all their spaces) is reserved in
    // the same transaction. Locks are always taken space first, then user.
    const reserved = { space: [] as string[], user: [] as string[] }
    if (toInvite.length > 0) {
      await db.transaction(async (tx) => {
        await lockBucket(tx, spaceBucket(space.organizationId))
        await lockBucket(tx, userBucket(userId))
        const [sent, userSent] = await Promise.all([
          sendTimes(tx, spaceBucket(space.organizationId), windowStart(now)),
          sendTimes(tx, userBucket(userId), windowStart(now)),
        ])
        const remaining = Math.min(
          remainingInviteEmails(sent, now),
          remainingUserInviteEmails(userSent, now)
        )
        const spaceRetry = inviteLimitRetryAfter(sent, now, toInvite.length)
        if (spaceRetry > 0) {
          throw limitError(
            { code: "INVITE_LIMIT", retryAfter: spaceRetry, scope: "space" },
            { remaining }
          )
        }
        const userRetry = inviteLimitRetryAfter(
          userSent,
          now,
          toInvite.length,
          INVITE_EMAILS_PER_USER_WINDOW
        )
        if (userRetry > 0) {
          throw limitError(
            { code: "INVITE_LIMIT", retryAfter: userRetry, scope: "user" },
            { remaining }
          )
        }
        reserved.space = await recordSends(
          tx,
          spaceBucket(space.organizationId),
          now,
          toInvite.length
        )
        reserved.user = await recordSends(
          tx,
          userBucket(userId),
          now,
          toInvite.length
        )
      })
    }
    const reservedByEmail = new Map(
      toInvite.map((email, index) => [
        email,
        [reserved.space[index], reserved.user[index]].filter(
          (id): id is string => id !== undefined
        ),
      ])
    )

    const results: InviteResult[] = []
    for (const email of normalized) {
      if (!isValidEmail(email)) {
        results.push({ email, status: "invalid" })
      } else if (memberEmails.has(email)) {
        results.push({ email, status: "already_member" })
      } else if (pendingByEmail.has(email)) {
        results.push({
          email,
          status: "already_invited",
          invitationId: pendingByEmail.get(email),
        })
      } else {
        // One at a time: each invite is a better-auth call that checks limits
        // and sends mail, and the batch is capped at 20.
        // oxlint-disable-next-line eslint/no-await-in-loop -- sequential on purpose
        const result = await invite(
          c.req.raw.headers,
          space.organizationId,
          email,
          role
        )
        const { snapshot, ...publicResult } = result
        results.push(publicResult)

        const slot = reservedByEmail.get(email)
        if (result.status === "invited" && result.invitationId) {
          // oxlint-disable-next-line eslint/no-await-in-loop -- sequential on purpose
          await recordAudit(db, {
            organizationId: space.organizationId,
            actor: actorOf(c),
            action: "invitation.create",
            target: { id: result.invitationId, label: email },
            details: { role: roleRefOf(role, roles) },
            snapshot: { after: snapshot },
          })
          // Starts the invitation's own resend cooldown.
          // oxlint-disable-next-line eslint/no-await-in-loop -- sequential on purpose
          await recordSends(
            db,
            invitationBucket(result.invitationId),
            new Date()
          )
        } else if (slot) {
          // Nothing was sent for this address: its slots go back.
          // oxlint-disable-next-line eslint/no-await-in-loop -- sequential on purpose
          await refundSends(db, slot)
        }
      }
    }

    if (results.some((result) => result.status === "invited")) {
      void publishFromRequest(c, space.organizationId, ["space"])
    }
    return c.json({ results })
  })

  .post("/:id/resend", async (c) => {
    const space = c.var.space
    requirePermission(space, { invitation: ["create"] })

    const invitation = await findPendingInvitation(
      space.organizationId,
      c.req.param("id")
    )
    if (!invitation)
      throw new ApiError(404, "NOT_FOUND", "Invitation not found")

    const roles = await loadRoles(getDb(), space.organizationId)
    if (!space.isOwner) {
      assertCanGrant(space, permissionsFor(invitation.role, roles))
      await assertCanGrantCalendarAccess(getDb(), space, invitation.role ?? "")
    }

    // Cooldown and daily cap are judged and recorded under one lock, so two
    // clicks (or two admins) cannot both pass.
    const db = getDb()
    const now = new Date()
    const reserved = await db.transaction(async (tx) => {
      await lockBucket(tx, spaceBucket(space.organizationId))
      await lockBucket(tx, userBucket(c.var.user.id))
      const [invitationSent, spaceSent, userSent] = await Promise.all([
        sendTimes(tx, invitationBucket(invitation.id), windowStart(now)),
        sendTimes(tx, spaceBucket(space.organizationId), windowStart(now)),
        sendTimes(tx, userBucket(c.var.user.id), windowStart(now)),
      ])
      const blocked = resendBlock({
        now,
        invitationSentAt: invitationSent,
        spaceSentAt: spaceSent,
        userSentAt: userSent,
      })
      if (blocked) throw limitError(blocked)

      return [
        ...(await recordSends(tx, spaceBucket(space.organizationId), now)),
        ...(await recordSends(tx, userBucket(c.var.user.id), now)),
        ...(await recordSends(tx, invitationBucket(invitation.id), now)),
      ]
    })

    // better-auth's own resend renews the expiry and sends the email again.
    const renewed = await auth.api
      .createInvitation({
        headers: c.req.raw.headers,
        body: {
          email: invitation.email,
          role: invitation.role ?? "member",
          organizationId: space.organizationId,
          resend: true,
        },
      })
      .catch(async (error: unknown) => {
        await refundSends(db, reserved)
        throw error
      })

    await recordAudit(db, {
      organizationId: space.organizationId,
      actor: actorOf(c),
      action: "invitation.resend",
      target: { id: renewed.id, label: invitation.email },
      // Only the renewed deadline changes.
      snapshot: snapshotDelta(
        { expiresAt: invitation.expiresAt },
        { expiresAt: renewed.expiresAt }
      ),
    })
    void publishFromRequest(c, space.organizationId, ["space"])
    return c.json({ invitationId: renewed.id, expiresAt: renewed.expiresAt })
  })

  .delete("/:id", async (c) => {
    const space = c.var.space
    requirePermission(space, { invitation: ["cancel"] })

    // Expired invitations can still be cancelled: they just are not listed.
    const invitation = await findPendingInvitation(
      space.organizationId,
      c.req.param("id"),
      { includeExpired: true }
    )
    if (!invitation)
      throw new ApiError(404, "NOT_FOUND", "Invitation not found")

    const roles = await loadRoles(getDb(), space.organizationId)
    if (!space.isOwner) {
      assertCanGrant(space, permissionsFor(invitation.role, roles))
      await assertCanGrantCalendarAccess(getDb(), space, invitation.role ?? "")
    }

    await auth.api.cancelInvitation({
      headers: c.req.raw.headers,
      body: { invitationId: invitation.id },
    })
    await recordAudit(getDb(), {
      organizationId: space.organizationId,
      actor: actorOf(c),
      action: "invitation.cancel",
      target: { id: invitation.id, label: invitation.email },
      details: { role: roleRefOf(invitation.role, roles) },
      snapshot: { before: invitationSnapshot(invitation) },
    })

    void publishFromRequest(c, space.organizationId, ["space"])
    return c.json({ ok: true })
  })

async function invite(
  headers: Headers,
  organizationId: string,
  email: string,
  role: string
): Promise<InviteOutcome> {
  try {
    const created = await auth.api.createInvitation({
      headers,
      body: { email, role, organizationId },
    })
    return {
      email,
      status: "invited",
      invitationId: created.id,
      snapshot: invitationSnapshot(created),
    }
  } catch (error) {
    // A race with another invite or join: the answer is still per email.
    const code = isAPIError(error)
      ? (error.body as { code?: string } | undefined)?.code
      : undefined
    if (code === "USER_IS_ALREADY_A_MEMBER_OF_THIS_ORGANIZATION") {
      return { email, status: "already_member" }
    }
    if (code === "USER_IS_ALREADY_INVITED_TO_THIS_ORGANIZATION") {
      return { email, status: "already_invited" }
    }
    console.error("[spaces] could not create invitation", error)
    return { email, status: "failed" }
  }
}
