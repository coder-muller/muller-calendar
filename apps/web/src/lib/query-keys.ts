/**
 * Every query key in one place. Anything about the active space starts with
 * `["space", spaceId]`, so switching spaces never shows another space's data
 * and one `invalidateQueries({ queryKey: ["space"] })` refreshes them all.
 */
export const queryKeys = {
  /** Prefix of everything scoped to a space. */
  spaceScope: ["space"] as const,
  current: (spaceId: string | null) => ["space", spaceId, "current"] as const,
  members: (spaceId: string | null) => ["space", spaceId, "members"] as const,
  roles: (spaceId: string | null) => ["space", spaceId, "roles"] as const,

  /** The spaces I belong to (better-auth `organization.list`). */
  mySpaces: ["spaces", "mine"] as const,
  /** Invitations sent to my e-mail (`GET /api/account/invitations`). */
  myInvitations: ["invitations", "mine"] as const,
  /** The public preview behind an invite link. */
  invitation: (invitationId: string) => ["invitation", invitationId] as const,

  ownedSpaces: ["account", "owned-spaces"] as const,
  sessions: ["account", "sessions"] as const,
} as const
