import { eq } from "drizzle-orm"
import { Hono } from "hono"
import { z } from "zod"

import { proofOf, withProof } from "../account/passkey-confirmation"
import { consumeConfirmation } from "../account/passkey-store"
import { actorOf, recordAudit, snapshotDelta } from "../audit/record"
import { auditRoutes } from "../audit/routes"
import { calendarsRoutes } from "../calendar/calendars-routes"
import { calendarAccessToWire } from "../calendar/member-access"
import { eventsRoutes } from "../calendar/events-routes"
import { templatesRoutes } from "../calendar/templates-routes"
import { holidaysRoutes } from "../calendar/holidays-routes"
import { importRoutes } from "../calendar/import/routes"
import { getDb } from "../db"
import { organizations } from "../db/schema"
import { ApiError } from "../http/errors"
import { deleteOwnedImages } from "../images/cleanup"
import { requireSession } from "../http/session"
import { realtimeRoutes } from "../realtime/routes"
import { publishFromRequest, publishRevoke } from "../realtime/publish"
import { jsonBody } from "../http/validate"
import { requireOwner, requireSpace, type SpaceEnv } from "./context"
import { findOldestSpaceId, ownerLabelOf } from "./db"
import { appearanceRoutes } from "./appearance-routes"
import { logoRoutes } from "./logo-routes"
import { invitationsRoutes } from "./invitations-routes"
import { membersRoutes } from "./members-routes"
import { deleteSpaceAsOwner, leaveSpace, transferOwnership } from "./ownership"
import { findSpaceMember } from "./queries"
import { OWNER_LABEL_MAX, OWNER_LABEL_MIN, OWNER_ROLE_LABEL } from "./shared"
import { requireSameSpace } from "./space-header"

const ownerLabelBody = z.object({
  label: z.string().trim().min(OWNER_LABEL_MIN).max(OWNER_LABEL_MAX),
})

const deleteBody = withProof({
  confirmName: z.string().max(200),
})

const transferBody = withProof({
  memberId: z.string().min(1).max(100),
  after: z.discriminatedUnion("type", [
    z.object({ type: z.literal("full") }),
    z.object({ type: z.literal("leave") }),
  ]),
})

async function loadSpace(organizationId: string) {
  const [space] = await getDb()
    .select({
      id: organizations.id,
      name: organizations.name,
      slug: organizations.slug,
      logo: organizations.logo,
      eventPalette: organizations.eventPalette,
      ownerRoleLabel: organizations.ownerRoleLabel,
      createdAt: organizations.createdAt,
    })
    .from(organizations)
    .where(eq(organizations.id, organizationId))
    .limit(1)
  if (!space) throw new ApiError(400, "NO_ACTIVE_SPACE", "No active space")
  return space
}

/** Everything under /api/spaces: a session and an active space are required. */
export const spacesRoutes = new Hono<SpaceEnv>()
  .use(requireSession)
  .use(requireSameSpace)
  .use(requireSpace)

  .get("/current", async (c) => {
    const space = c.var.space
    const { ownerRoleLabel, ...current } = await loadSpace(space.organizationId)

    return c.json({
      // What the space calls its owner ("Dono" until it renames it).
      space: { ...current, ownerLabel: ownerLabelOf(ownerRoleLabel) },
      me: {
        memberId: space.memberId,
        isOwner: space.isOwner,
        permissions: space.permissions,
        calendarAccess: calendarAccessToWire(space.calendarAccess),
      },
    })
  })

  // Only the owner names the owner's position; nobody else holds it.
  .patch("/owner-label", jsonBody(ownerLabelBody), async (c) => {
    const space = c.var.space
    requireOwner(space)

    const { label } = c.req.valid("json")
    const db = getDb()
    const current = await loadSpace(space.organizationId)
    const before = ownerLabelOf(current.ownerRoleLabel)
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
          action: "space.update",
          target: { id: current.id, label: current.name },
          details: { changes: [{ field: "label", from: before, to: label }] },
          snapshot: snapshotDelta(
            { ownerLabel: before },
            { ownerLabel: label }
          ),
        })
      }
    })

    void publishFromRequest(c, space.organizationId, ["space"])
    return c.json({ ownerLabel: label })
  })

  .delete("/current", jsonBody(deleteBody), async (c) => {
    const space = c.var.space
    requireOwner(space)

    const { confirmName, ...proofFields } = c.req.valid("json")
    const current = await loadSpace(space.organizationId)
    // Typing the name is checked before the code is spent.
    if (confirmName.trim() !== current.name) {
      throw new ApiError(400, "NAME_MISMATCH", "The name does not match")
    }

    await consumeConfirmation({
      userId: c.var.user.id,
      action: "delete-space",
      proof: proofOf(proofFields),
    })

    const db = getDb()
    await db.transaction((tx) =>
      deleteSpaceAsOwner(tx, space.organizationId, c.var.user.id)
    )

    await deleteOwnedImages({ spaceIds: [space.organizationId] })

    // Everyone in the space, the owner included, loses it.
    void publishRevoke({ spaceId: space.organizationId })
    return c.json({ nextSpaceId: await findOldestSpaceId(db, c.var.user.id) })
  })

  // Replaces better-auth's /organization/leave (disabled), which would leave
  // the session pointing at a space the person no longer belongs to.
  .post("/leave", async (c) => {
    const space = c.var.space
    const nextSpaceId = await getDb().transaction((tx) =>
      leaveSpace(tx, space.organizationId, actorOf(c))
    )
    void publishRevoke({
      spaceId: space.organizationId,
      userId: c.var.user.id,
    })
    // Their private calendars are gone and the member list changed.
    void publishFromRequest(c, space.organizationId, [
      "space",
      "calendars",
      "events",
    ])
    return c.json({ nextSpaceId })
  })

  .post("/transfer-ownership", jsonBody(transferBody), async (c) => {
    const space = c.var.space
    requireOwner(space)

    const { memberId, after, ...proofFields } = c.req.valid("json")

    // Cheap checks first, so a typo does not burn the code.
    const target = await findSpaceMember(space.organizationId, memberId)
    if (!target) throw new ApiError(404, "NOT_FOUND", "Member not found")
    if (target.id === space.memberId) {
      throw new ApiError(
        400,
        "CANNOT_TRANSFER_TO_SELF",
        "Pick another member to receive the space"
      )
    }

    await consumeConfirmation({
      userId: c.var.user.id,
      action: "transfer-ownership",
      proof: proofOf(proofFields),
    })

    const db = getDb()
    await db.transaction((tx) =>
      transferOwnership(tx, {
        organizationId: space.organizationId,
        currentUserId: c.var.user.id,
        actor: actorOf(c),
        targetMemberId: target.id,
        after,
      })
    )

    const left = after.type === "leave"
    if (left) {
      void publishRevoke({
        spaceId: space.organizationId,
        userId: c.var.user.id,
      })
    }
    void publishFromRequest(c, space.organizationId, [
      "space",
      "calendars",
      "events",
    ])
    return c.json({
      left,
      nextSpaceId: left ? await findOldestSpaceId(db, c.var.user.id) : null,
    })
  })

  .route("/realtime", realtimeRoutes)
  .route("/members", membersRoutes)
  .route("/invitations", invitationsRoutes)
  .route("/calendars", calendarsRoutes)
  .route("/templates", templatesRoutes)
  .route("/events", eventsRoutes)
  .route("/holidays", holidaysRoutes)
  .route("/appearance", appearanceRoutes)
  .route("/logo", logoRoutes)
  .route("/audit", auditRoutes)
  .route("/imports", importRoutes)
