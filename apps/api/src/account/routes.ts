import { and, asc, eq, gt, inArray, like, sql } from "drizzle-orm"
import { Hono } from "hono"
import { z } from "zod"

import { actorOf, recordAudit, snapshotOf } from "../audit/record"
import { auth } from "../auth/server"
import { getDb } from "../db"
import {
  invitations,
  members,
  organizationRoles,
  organizations,
  sessions,
  users,
  verifications,
} from "../db/schema"
import { ApiError } from "../http/errors"
import { deleteOwnedImages } from "../images/cleanup"
import { requireSession, type SessionEnv } from "../http/session"
import { jsonBody } from "../http/validate"
import type { Executor } from "../spaces/db"
import { hasOwnerRole } from "../spaces/permissions"
import { deleteSpace, transferOwnership } from "../spaces/ownership"
import { loadRoles, roleRefOf } from "../spaces/roles"
import { clearBuckets } from "../send-events"
import {
  CONFIRMATION_ACTIONS,
  confirmationIdentifier,
} from "./confirmation-code"
import { confirmationBucket, issueConfirmationCode } from "./confirmation-store"
import { photoRoutes } from "./photo-routes"
import {
  createPasskeyGrant,
  consumeConfirmation,
  issuePasskeyChallenge,
} from "./passkey-store"
import {
  passkeyChallengeBucket,
  passkeyChallengeIdentifier,
  passkeyGrantIdentifier,
  proofOf,
  withProof,
} from "./passkey-confirmation"
import {
  mapUserInvitations,
  roleLabelKey,
  type UserInvitationRow,
} from "./user-invitations"

const MAX_PLAN_ITEMS = 100

const codeBody = z.object({ action: z.enum(CONFIRMATION_ACTIONS) })

const deleteAccountBody = withProof({
  plan: z
    .array(
      z.discriminatedUnion("action", [
        z.object({
          spaceId: z.string().min(1).max(100),
          action: z.literal("transfer"),
          memberId: z.string().min(1).max(100),
        }),
        z.object({
          spaceId: z.string().min(1).max(100),
          action: z.literal("delete"),
        }),
      ])
    )
    .max(MAX_PLAN_ITEMS),
})

/** Proof of "add-passkey": the emailed code, or a passkey already on file. */
const passkeyGrantBody = withProof({})

/** Spaces where the user is an owner; `lock` serializes against transfers. */
async function ownedMemberships(
  executor: Executor,
  userId: string,
  { lock = false }: { lock?: boolean } = {}
) {
  const query = executor
    .select({
      memberId: members.id,
      organizationId: members.organizationId,
      role: members.role,
    })
    .from(members)
    .where(and(eq(members.userId, userId), like(members.role, "%owner%")))
    .orderBy(asc(members.createdAt))

  const rows = lock ? await query.for("update") : await query
  // LIKE only narrows; the exact role list is checked here.
  return rows.filter((row) => hasOwnerRole(row.role))
}

export const accountRoutes = new Hono<SessionEnv>()
  .use(requireSession)
  .route("/photo", photoRoutes)

  .post("/confirmation-code", jsonBody(codeBody), async (c) => {
    const { action } = c.req.valid("json")
    const result = await issueConfirmationCode({
      userId: c.var.user.id,
      email: c.var.user.email,
      action,
    })
    return c.json(result)
  })

  /**
   * Asks the user's passkeys to confirm `action`: the options go to
   * `startAuthentication`, and the signed result comes back as the `passkey`
   * proof of the action itself.
   */
  .post("/passkey-challenge", jsonBody(codeBody), async (c) => {
    const { action } = c.req.valid("json")
    const options = await issuePasskeyChallenge({
      userId: c.var.user.id,
      action,
    })
    return c.json({ options })
  })

  /**
   * Confirms "add-passkey" and lets THIS session register one passkey for a
   * few minutes (the better-auth hooks check the grant).
   */
  .post("/passkey-grant", jsonBody(passkeyGrantBody), async (c) => {
    await consumeConfirmation({
      userId: c.var.user.id,
      action: "add-passkey",
      proof: proofOf(c.req.valid("json")),
    })
    return c.json(await createPasskeyGrant(c.var.session.id))
  })

  /** The signed-in user's pending, unexpired invitations (the inbox). */
  .get("/invitations", async (c) => {
    const db = getDb()
    const rows: UserInvitationRow[] = await db
      .select({
        id: invitations.id,
        role: invitations.role,
        expiresAt: invitations.expiresAt,
        spaceId: organizations.id,
        spaceName: organizations.name,
        spaceLogo: organizations.logo,
        inviterName: users.name,
      })
      .from(invitations)
      .innerJoin(
        organizations,
        eq(organizations.id, invitations.organizationId)
      )
      .innerJoin(users, eq(users.id, invitations.inviterId))
      .where(
        and(
          sql`lower(${invitations.email}) = ${c.var.user.email.toLowerCase()}`,
          eq(invitations.status, "pending"),
          gt(invitations.expiresAt, new Date())
        )
      )

    const spaceIds = [...new Set(rows.map((row) => row.spaceId))]
    const roleRows =
      spaceIds.length === 0
        ? []
        : await db
            .select({
              organizationId: organizationRoles.organizationId,
              role: organizationRoles.role,
              label: organizationRoles.label,
            })
            .from(organizationRoles)
            .where(inArray(organizationRoles.organizationId, spaceIds))

    const labels = new Map(
      roleRows.map((row) => [
        roleLabelKey(row.organizationId, row.role),
        row.label,
      ])
    )
    return c.json({ invitations: mapUserInvitations(rows, labels) })
  })

  .get("/owned-spaces", async (c) => {
    const db = getDb()
    const owned = await ownedMemberships(db, c.var.user.id)
    if (owned.length === 0) return c.json({ spaces: [] })

    const ids = owned.map((row) => row.organizationId)
    const [spaceRows, memberRows] = await Promise.all([
      db
        .select({
          id: organizations.id,
          name: organizations.name,
          logo: organizations.logo,
        })
        .from(organizations)
        .where(inArray(organizations.id, ids)),
      db
        .select({
          id: members.id,
          organizationId: members.organizationId,
          userId: members.userId,
          name: users.name,
          email: users.email,
          image: users.image,
        })
        .from(members)
        .innerJoin(users, eq(users.id, members.userId))
        .where(inArray(members.organizationId, ids))
        .orderBy(asc(members.createdAt)),
    ])

    const spaces = owned.flatMap((membership) => {
      const space = spaceRows.find(
        (row) => row.id === membership.organizationId
      )
      if (!space) return []

      const inSpace = memberRows.filter(
        (row) => row.organizationId === space.id
      )
      return [
        {
          id: space.id,
          name: space.name,
          logo: space.logo,
          memberCount: inSpace.length,
          candidates: inSpace
            .filter((row) => row.userId !== c.var.user.id)
            .map((row) => ({
              memberId: row.id,
              name: row.name,
              email: row.email,
              image: row.image,
            })),
        },
      ]
    })

    return c.json({ spaces })
  })

  .delete("/", jsonBody(deleteAccountBody), async (c) => {
    const userId = c.var.user.id
    const actor = actorOf(c)
    const { plan, ...proofFields } = c.req.valid("json")
    const db = getDb()

    // Validate the whole plan before spending the code.
    const owned = await ownedMemberships(db, userId)
    assertPlanCovers(
      plan.map((item) => item.spaceId),
      owned.map((row) => row.organizationId)
    )

    const transferTargets = plan.flatMap((item) =>
      item.action === "transfer" ? [item.memberId] : []
    )
    const targets =
      transferTargets.length === 0
        ? []
        : await db
            .select({
              id: members.id,
              organizationId: members.organizationId,
              userId: members.userId,
            })
            .from(members)
            .where(inArray(members.id, transferTargets))

    for (const item of plan) {
      if (item.action !== "transfer") continue
      const target = targets.find((row) => row.id === item.memberId)
      if (
        !target ||
        target.organizationId !== item.spaceId ||
        target.userId === userId
      ) {
        throw new ApiError(
          400,
          "INVALID_TRANSFER_TARGET",
          "Pick another member of the same space"
        )
      }
    }

    await consumeConfirmation({
      userId,
      action: "delete-account",
      proof: proofOf(proofFields),
    })

    await db.transaction(async (tx) => {
      // Re-read under lock: a transfer to this user while the request ran
      // would otherwise be deleted along with the account.
      const locked = await ownedMemberships(tx, userId, { lock: true })
      assertPlanCovers(
        plan.map((item) => item.spaceId),
        locked.map((row) => row.organizationId)
      )

      // A transaction runs one statement at a time, so these cannot be
      // parallel anyway.
      for (const item of plan) {
        if (item.action === "transfer") {
          // oxlint-disable-next-line eslint/no-await-in-loop -- sequential inside one transaction
          await transferOwnership(tx, {
            organizationId: item.spaceId,
            currentUserId: userId,
            actor,
            targetMemberId: item.memberId,
            after: { type: "leave" },
          })
        } else {
          // oxlint-disable-next-line eslint/no-await-in-loop -- sequential inside one transaction
          await deleteSpace(tx, item.spaceId)
        }
      }

      // What is left are memberships in spaces that outlive the account (the
      // owned ones were transferred or deleted above); the cascade below
      // would drop them without a trace.
      const remaining = await tx
        .select({
          id: members.id,
          organizationId: members.organizationId,
          role: members.role,
          createdAt: members.createdAt,
        })
        .from(members)
        .where(eq(members.userId, userId))
      for (const membership of remaining) {
        // oxlint-disable-next-line eslint/no-await-in-loop -- sequential inside one transaction
        const roles = await loadRoles(tx, membership.organizationId)
        // oxlint-disable-next-line eslint/no-await-in-loop -- sequential inside one transaction
        await recordAudit(tx, {
          organizationId: membership.organizationId,
          actor,
          action: "member.leave",
          details: { role: roleRefOf(membership.role, roles) },
          snapshot: { before: snapshotOf({ ...membership, userId }) },
        })
      }

      // Exact identifiers: a LIKE pattern would treat `%` and `_` in an id as
      // wildcards and could delete another user's codes. Grants are per
      // session, so the sessions are listed before they cascade away.
      const sessionRows = await tx
        .select({ id: sessions.id })
        .from(sessions)
        .where(eq(sessions.userId, userId))
      await tx
        .delete(verifications)
        .where(
          inArray(verifications.identifier, [
            ...CONFIRMATION_ACTIONS.flatMap((action) => [
              confirmationIdentifier(action, userId),
              passkeyChallengeIdentifier(action, userId),
            ]),
            ...sessionRows.map((row) => passkeyGrantIdentifier(row.id)),
          ])
        )
      await clearBuckets(tx, [
        ...CONFIRMATION_ACTIONS.map((action) =>
          confirmationBucket(action, userId)
        ),
        passkeyChallengeBucket(userId),
      ])
      // Sessions, accounts, passkeys and remaining memberships cascade.
      await tx.delete(users).where(eq(users.id, userId))
    })

    // Rows are gone (the plan was validated and applied in full): their
    // stored photo and the deleted spaces' logos go too, transferred ones stay.
    await deleteOwnedImages({
      userId,
      spaceIds: plan.flatMap((item) =>
        item.action === "delete" ? [item.spaceId] : []
      ),
    })

    // The session row is gone; this only clears the cookie in the browser.
    const signedOut = await auth.api
      .signOut({ headers: c.req.raw.headers, returnHeaders: true })
      .catch(() => null)
    for (const cookie of signedOut?.headers.getSetCookie() ?? []) {
      c.header("Set-Cookie", cookie, { append: true })
    }

    return c.json({ ok: true })
  })

/** The plan must name every owned space exactly once, and nothing else. */
function assertPlanCovers(planned: string[], owned: string[]) {
  const unique = new Set(planned)
  const complete =
    unique.size === planned.length &&
    unique.size === owned.length &&
    owned.every((id) => unique.has(id))

  if (!complete) {
    throw new ApiError(
      400,
      "PLAN_INCOMPLETE",
      "The plan must cover every space you own"
    )
  }
}
