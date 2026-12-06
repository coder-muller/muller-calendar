import { and, eq, gt } from "drizzle-orm"

import { getDb } from "../db"
import { invitations, members } from "../db/schema"
import { displayRoleLabel } from "./db"
import { resolvePermissions, roleParts } from "./permissions"
import type { RoleSet, StoredRole } from "./roles"
import type { RolePermissions } from "./shared"

export async function findSpaceMember(
  organizationId: string,
  memberId: string
) {
  const [member] = await getDb()
    .select({ id: members.id, userId: members.userId, role: members.role })
    .from(members)
    .where(
      and(eq(members.organizationId, organizationId), eq(members.id, memberId))
    )
    .limit(1)
  return member
}

/** A pending invitation of the space; `includeExpired` is for cancelling. */
export async function findPendingInvitation(
  organizationId: string,
  invitationId: string,
  { includeExpired = false }: { includeExpired?: boolean } = {}
) {
  const [invitation] = await getDb()
    .select({
      id: invitations.id,
      email: invitations.email,
      role: invitations.role,
      status: invitations.status,
      expiresAt: invitations.expiresAt,
      createdAt: invitations.createdAt,
      inviterId: invitations.inviterId,
    })
    .from(invitations)
    .where(
      and(
        eq(invitations.organizationId, organizationId),
        eq(invitations.id, invitationId),
        eq(invitations.status, "pending"),
        includeExpired ? undefined : gt(invitations.expiresAt, new Date())
      )
    )
    .limit(1)
  return invitation
}

/** The label people read for a stored `role` value (one key, or several). */
export function roleLabelFor(role: string | null, roles: RoleSet) {
  const keys = roleParts(role ?? "")
  if (keys.length === 0) return ""
  return keys
    .map((key) =>
      displayRoleLabel(key, roles.get(key)?.label, roles.ownerLabel)
    )
    .join(", ")
}

/** What a stored `role` value allows, resolved against the space's roles. */
export function permissionsFor(
  role: string | null,
  roles: ReadonlyMap<string, StoredRole>
): RolePermissions {
  return resolvePermissions(
    role ?? "",
    new Map([...roles].map(([key, stored]) => [key, stored.permissions]))
  )
}
