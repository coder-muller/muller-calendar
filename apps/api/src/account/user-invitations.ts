import { displayRoleLabel } from "../spaces/db"
import { roleParts } from "../spaces/permissions"

export type UserInvitationRow = {
  id: string
  role: string | null
  expiresAt: Date
  spaceId: string
  spaceName: string
  spaceLogo: string | null
  inviterName: string
}

/** `${spaceId}:${roleKey}` to the label stored for that role. */
export type RoleLabels = ReadonlyMap<string, string | null>

export function roleLabelKey(spaceId: string, roleKey: string) {
  return `${spaceId}:${roleKey}`
}

/**
 * The invitation inbox as the web renders it: real role labels (custom roles
 * included; several comma-separated roles are joined), the space's name and
 * logo, and soonest-to-expire first.
 */
export function mapUserInvitations(
  rows: readonly UserInvitationRow[],
  labels: RoleLabels
) {
  return rows
    .toSorted((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime())
    .map((row) => ({
      id: row.id,
      space: { id: row.spaceId, name: row.spaceName, logo: row.spaceLogo },
      roleLabel: roleParts(row.role ?? "")
        .map((key) =>
          displayRoleLabel(key, labels.get(roleLabelKey(row.spaceId, key)))
        )
        .join(", "),
      inviterName: row.inviterName,
      expiresAt: row.expiresAt,
    }))
}
