import { and, eq, gt, inArray } from "drizzle-orm"
import { isAPIError } from "better-auth/api"
import { Hono } from "hono"
import { z } from "zod"

import { auth } from "../auth/server"
import { getDb } from "../db"
import { invitations, members, users } from "../db/schema"
import { ApiError } from "../http/errors"
import { jsonBody } from "../http/validate"
import { lockBucket, recordSends, refundSends, sendTimes } from "../send-events"
import { assertCanGrant, requirePermission, type SpaceEnv } from "./context"
import {
  INVITE_WINDOW_SECONDS,
  inviteLimitRetryAfter,
  isValidEmail,
  normalizeEmails,
  remainingInviteEmails,
  resendBlock,
  type InviteStatus,
} from "./invitations"
import { permissionsFor, findPendingInvitation } from "./queries"
import { loadRoles } from "./roles"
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

const spaceBucket = (organizationId: string) => `invite-space:${organizationId}`
const invitationBucket = (invitationId: string) => `invite:${invitationId}`
const windowStart = (now: Date) =>
  new Date(now.getTime() - INVITE_WINDOW_SECONDS * 1000)

function limitError(
  blocked: { code: "COOLDOWN" | "INVITE_LIMIT"; retryAfter: number },
  extra: Record<string, unknown> = {}
) {
  return new ApiError(
    429,
    blocked.code,
    blocked.code === "COOLDOWN"
      ? "Wait before sending this invitation again"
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
    const roles = await loadRoles(db, space.organizationId)
    const target = roles.get(role)
    if (!target) throw new ApiError(404, "ROLE_NOT_FOUND", "Role not found")
    if (!space.isOwner) assertCanGrant(space, target.permissions)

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
    const reserved =
      toInvite.length === 0
        ? []
        : await db.transaction(async (tx) => {
            await lockBucket(tx, spaceBucket(space.organizationId))
            const sent = await sendTimes(
              tx,
              spaceBucket(space.organizationId),
              windowStart(now)
            )
            const retryAfter = inviteLimitRetryAfter(sent, now, toInvite.length)
            if (retryAfter > 0) {
              throw limitError(
                { code: "INVITE_LIMIT", retryAfter },
                { remaining: remainingInviteEmails(sent, now) }
              )
            }
            return recordSends(
              tx,
              spaceBucket(space.organizationId),
              now,
              toInvite.length
            )
          })
    const reservedByEmail = new Map(
      toInvite.map((email, index) => [email, reserved[index]])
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
        results.push(result)

        const slot = reservedByEmail.get(email)
        if (result.status === "invited" && result.invitationId) {
          // Starts the invitation's own resend cooldown.
          // oxlint-disable-next-line eslint/no-await-in-loop -- sequential on purpose
          await recordSends(
            db,
            invitationBucket(result.invitationId),
            new Date()
          )
        } else if (slot) {
          // Nothing was sent for this address: the slot goes back.
          // oxlint-disable-next-line eslint/no-await-in-loop -- sequential on purpose
          await refundSends(db, [slot])
        }
      }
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

    if (!space.isOwner) {
      const roles = await loadRoles(getDb(), space.organizationId)
      assertCanGrant(space, permissionsFor(invitation.role, roles))
    }

    // Cooldown and daily cap are judged and recorded under one lock, so two
    // clicks (or two admins) cannot both pass.
    const db = getDb()
    const now = new Date()
    const reserved = await db.transaction(async (tx) => {
      await lockBucket(tx, spaceBucket(space.organizationId))
      const [invitationSent, spaceSent] = await Promise.all([
        sendTimes(tx, invitationBucket(invitation.id), windowStart(now)),
        sendTimes(tx, spaceBucket(space.organizationId), windowStart(now)),
      ])
      const blocked = resendBlock({
        now,
        invitationSentAt: invitationSent,
        spaceSentAt: spaceSent,
      })
      if (blocked) throw limitError(blocked)

      return [
        ...(await recordSends(tx, spaceBucket(space.organizationId), now)),
        ...(await recordSends(tx, invitationBucket(invitation.id), now)),
      ]
    })

    try {
      // better-auth's own resend renews the expiry and sends the email again.
      const renewed = await auth.api.createInvitation({
        headers: c.req.raw.headers,
        body: {
          email: invitation.email,
          role: invitation.role ?? "member",
          organizationId: space.organizationId,
          resend: true,
        },
      })
      return c.json({ invitationId: renewed.id, expiresAt: renewed.expiresAt })
    } catch (error) {
      await refundSends(db, reserved)
      throw error
    }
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

    if (!space.isOwner) {
      const roles = await loadRoles(getDb(), space.organizationId)
      assertCanGrant(space, permissionsFor(invitation.role, roles))
    }

    await auth.api.cancelInvitation({
      headers: c.req.raw.headers,
      body: { invitationId: invitation.id },
    })

    return c.json({ ok: true })
  })

async function invite(
  headers: Headers,
  organizationId: string,
  email: string,
  role: string
): Promise<InviteResult> {
  try {
    const created = await auth.api.createInvitation({
      headers,
      body: { email, role, organizationId },
    })
    return { email, status: "invited", invitationId: created.id }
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
