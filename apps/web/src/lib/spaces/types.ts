import type { AuthenticationResponseJSON } from "@simplewebauthn/browser"
import type { CalendarAccessLevel, CalendarColor } from "api/calendar-shared"
import type {
  EventPalette,
  PermissionCatalogEntry,
  RoleCalendarAccess,
} from "api/spaces-shared"

/** Per resource, the actions a role allows (the shape the API sends). */
export type PermissionMap = Record<string, string[]>

export type SpaceSummary = {
  id: string
  name: string
  slug: string
  logo: string | null
  createdAt: string
}

/** `GET /api/spaces/current`. */
export type CurrentSpace = {
  space: SpaceSummary & {
    /** How the space's events are coloured: pastels or "vivid". */
    eventPalette: EventPalette
  }
  me: {
    memberId: string
    /** Role key (`owner`, `admin`, `member` or a custom one). */
    role: string
    roleLabel: string
    isOwner: boolean
    permissions: PermissionMap
  }
}

export type SpaceMember = {
  id: string
  userId: string
  name: string
  email: string
  image: string | null
  role: string
  roleLabel: string
  isOwner: boolean
  isMe: boolean
  createdAt: string
}

export type SpaceInvitation = {
  id: string
  email: string
  role: string
  roleLabel: string
  inviterName: string
  expiresAt: string
  createdAt: string
}

/** `GET /api/spaces/members`. */
export type SpaceMembers = {
  members: SpaceMember[]
  invitations: SpaceInvitation[]
}

export type SpaceRole = {
  /** Database id; null for the static owner role. */
  id: string | null
  /** The key members and invitations point at. */
  role: string
  label: string
  permissions: PermissionMap
  isOwner: boolean
  memberCount: number
  /** Whether I may invite with, assign or put someone in this role. */
  assignable: boolean
  /** Which shared calendars the role reaches (only those I can see). */
  calendarAccess: RoleCalendarAccess
}

/** A shared calendar I can see, as the roles screen lists it. */
export type RoleCalendar = {
  id: string
  name: string
  color: CalendarColor
  kind: "standard" | "holidays"
  /** My own level on it: the most I may grant. */
  myAccess: CalendarAccessLevel
}

/** `GET /api/spaces/roles`. */
export type SpaceRoles = {
  roles: SpaceRole[]
  catalog: readonly PermissionCatalogEntry[]
  /** The shared calendars I can see, standard ones first, holidays last. */
  calendars: RoleCalendar[]
  /** My own effective access is every shared calendar (so I may hand that out). */
  calendarAccessFull: boolean
}

export type InviteStatus =
  | "invited"
  | "already_member"
  | "already_invited"
  | "invalid"
  /** Valid and new, but the e-mail could not be sent: resend it later. */
  | "failed"

export type InviteResult = {
  email: string
  status: InviteStatus
  invitationId?: string | undefined
}

export type ConfirmationAction =
  | "delete-account"
  | "delete-space"
  | "transfer-ownership"
  | "add-passkey"
  | "ban-user"
  | "revoke-user-sessions"
  | "remove-user"

/**
 * The same shape with type aliases instead of interfaces, so it is accepted
 * where the API's schema expects an object with free keys (an interface has
 * no implicit index signature).
 */
type PlainJSON<T> = T extends object ? { [K in keyof T]: PlainJSON<T[K]> } : T

/** What proves it is me on a destructive action: the e-mailed code or a passkey. */
export type ConfirmationProof =
  | { code: string }
  | { passkey: PlainJSON<AuthenticationResponseJSON> }

export type OwnedSpace = {
  id: string
  name: string
  logo: string | null
  memberCount: number
  /** Members who could take over, if any. */
  candidates: {
    memberId: string
    name: string
    email: string
    image: string | null
  }[]
}

export type AccountDeletionStep =
  | { spaceId: string; action: "transfer"; memberId: string }
  | { spaceId: string; action: "delete" }

export type TransferAfter = { type: "keep"; role: string } | { type: "leave" }

/** An invitation addressed to me: `GET /api/account/invitations`. */
export type MyInvitation = {
  id: string
  space: { id: string; name: string; logo: string | null }
  /** Real label, custom roles included. */
  roleLabel: string
  inviterName: string
  expiresAt: string
}

/** `GET /api/invitations/:id` (public). */
export type InvitationPreview = {
  status:
    | "pending"
    | "expired"
    | "canceled"
    | "accepted"
    | "rejected"
    | "not_found"
  space?: { name: string; logo: string | null } | undefined
  inviterName?: string | undefined
  roleLabel?: string | undefined
  /** `g•••@gmail.com`: never reveals whether an account exists. */
  emailHint?: string | undefined
  expiresAt?: string | undefined
  /** Null when signed out; otherwise whether the session e-mail matches. */
  forMe: boolean | null
}
