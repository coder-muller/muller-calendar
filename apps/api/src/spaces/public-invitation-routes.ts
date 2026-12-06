import { and, eq } from "drizzle-orm"
import { Hono } from "hono"

import { auth } from "../auth/server"
import { getDb } from "../db"
import {
  invitations,
  organizationRoles,
  organizations,
  users,
} from "../db/schema"
import { parseImageUrl } from "../images/policy"
import { signedImageUrl } from "../images/service"
import { displayRoleLabel } from "./db"
import { maskEmail } from "./invitations"
import { roleParts } from "./permissions"

type InvitationStatus =
  | "pending"
  | "expired"
  | "canceled"
  | "accepted"
  | "rejected"
  | "not_found"

type InvitationPreview = {
  status: InvitationStatus
  space?: { name: string; logo: string | null }
  inviterName?: string
  roleLabel?: string
  emailHint?: string
  expiresAt?: Date
  /** null when signed out; otherwise whether the session email is the invitee. */
  forMe: boolean | null
}

/** The ids better-auth generates; anything else cannot exist. */
const INVITATION_ID = /^[A-Za-z0-9_-]{1,128}$/

/** Resolves what a stored status means right now. */
export function resolveStatus(status: string, expiresAt: Date, now: Date) {
  if (status === "accepted" || status === "rejected" || status === "canceled") {
    return status
  }
  return expiresAt.getTime() <= now.getTime() ? "expired" : "pending"
}

async function sessionEmail(headers: Headers) {
  try {
    const result = await auth.api.getSession({ headers })
    return result?.user.email.toLowerCase() ?? null
  } catch {
    return null
  }
}

/**
 * Public: the invitation page must render for someone who is signed out (and
 * may not have an account yet). It never says whether an account exists for
 * the invited address; the address is masked, and `forMe` is only computed
 * from the caller's own session.
 */
export const publicInvitationRoutes = new Hono().get("/:id", async (c) => {
  // The id is a bearer link; keep every answer out of shared caches.
  c.header("Cache-Control", "no-store")

  const id = c.req.param("id")
  const notFound: InvitationPreview = { status: "not_found", forMe: null }
  if (!INVITATION_ID.test(id)) return c.json(notFound)

  const [row] = await getDb()
    .select({
      email: invitations.email,
      role: invitations.role,
      status: invitations.status,
      expiresAt: invitations.expiresAt,
      organizationId: invitations.organizationId,
      spaceName: organizations.name,
      spaceLogo: organizations.logo,
      inviterName: users.name,
      roleLabel: organizationRoles.label,
      ownerRoleLabel: organizations.ownerRoleLabel,
    })
    .from(invitations)
    .innerJoin(organizations, eq(organizations.id, invitations.organizationId))
    .innerJoin(users, eq(users.id, invitations.inviterId))
    .leftJoin(
      organizationRoles,
      and(
        eq(organizationRoles.organizationId, invitations.organizationId),
        eq(organizationRoles.role, invitations.role)
      )
    )
    .where(eq(invitations.id, id))
    .limit(1)

  if (!row) return c.json(notFound)

  const email = await sessionEmail(c.req.raw.headers)
  const forMe = email === null ? null : email === row.email.toLowerCase()
  const status = resolveStatus(row.status, row.expiresAt, new Date())

  // A finished invitation only needs to say so.
  if (status !== "pending" && status !== "expired") {
    return c.json({ status, forMe } satisfies InvitationPreview)
  }

  // The visitor holds no session, so an uploaded logo is a signed URL (the
  // invitation id is the proof); DiceBear and legacy values stay as they are.
  const upload = parseImageUrl(row.spaceLogo)
  const logo = upload ? (await signedImageUrl(upload)).url : row.spaceLogo

  const key = roleParts(row.role ?? "")[0] ?? ""
  const preview: InvitationPreview = {
    status,
    space: { name: row.spaceName, logo },
    inviterName: row.inviterName,
    roleLabel: displayRoleLabel(key, row.roleLabel, row.ownerRoleLabel),
    emailHint: maskEmail(row.email),
    expiresAt: row.expiresAt,
    forMe,
  }
  return c.json(preview)
})
