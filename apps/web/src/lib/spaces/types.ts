import type { AuthenticationResponseJSON } from "@simplewebauthn/browser"
import type { CalendarColor, CalendarKind } from "api/calendar-shared"
import type {
  AccessPresetKey,
  EventPalette,
  MemberAccess,
  MemberCalendarAccess,
  PermissionMap as SharedPermissionMap,
} from "api/spaces-shared"

/** A member's permissions: per resource, the actions it allows. */
export type PermissionMap = SharedPermissionMap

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
    /** What the space calls its owner ("Dono" unless renamed). */
    ownerLabel: string
  }
  me: {
    memberId: string
    isOwner: boolean
    permissions: PermissionMap
    calendarAccess: MemberCalendarAccess
  }
}

export type SpaceMember = {
  id: string
  userId: string
  name: string
  email: string
  image: string | null
  isOwner: boolean
  isMe: boolean
  createdAt: string
  /** Null for the owner, who holds everything. */
  access: MemberAccess | null
}

export type SpaceInvitation = {
  id: string
  email: string
  preset: AccessPresetKey
  inviterName: string
  expiresAt: string
  createdAt: string
}

/** A shared calendar, as the access editor lists it. */
export type SpaceCalendarRef = {
  id: string
  name: string
  color: CalendarColor
  kind: CalendarKind
}

/** `GET /api/spaces/members`. */
export type SpaceMembers = {
  ownerLabel: string
  calendars: SpaceCalendarRef[]
  members: SpaceMember[]
  invitations: SpaceInvitation[]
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

/** What happens to the previous owner: stays with full access, or leaves. */
export type TransferAfter = { type: "full" } | { type: "leave" }

/** An invitation addressed to me: `GET /api/account/invitations`. */
export type MyInvitation = {
  id: string
  space: { id: string; name: string; logo: string | null }
  /** The access the invitation grants. */
  preset: AccessPresetKey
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
  preset?: AccessPresetKey | undefined
  /** `g•••@gmail.com`: never reveals whether an account exists. */
  emailHint?: string | undefined
  expiresAt?: string | undefined
  /** Null when signed out; otherwise whether the session e-mail matches. */
  forMe: boolean | null
}
