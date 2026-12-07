import { isAccessPreset } from "../spaces/shared"

export type UserInvitationRow = {
  id: string
  accessPreset: string
  expiresAt: Date
  spaceId: string
  spaceName: string
  spaceLogo: string | null
  inviterName: string
}

/**
 * The invitation inbox as the web renders it: the access the invitation gives
 * ("basic" or "full"), the space's name and logo, and soonest-to-expire first.
 */
export function mapUserInvitations(rows: readonly UserInvitationRow[]) {
  return rows
    .toSorted((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime())
    .map((row) => ({
      id: row.id,
      space: { id: row.spaceId, name: row.spaceName, logo: row.spaceLogo },
      preset: isAccessPreset(row.accessPreset) ? row.accessPreset : "basic",
      inviterName: row.inviterName,
      expiresAt: row.expiresAt,
    }))
}
