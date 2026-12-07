import type { PermissionAction, PermissionResource } from "api/spaces-shared"
import { useQuery } from "@tanstack/react-query"

import { api, unwrap } from "@/lib/api"
import type { authClient } from "@/lib/auth/client"
import { queryKeys } from "@/lib/query-keys"
import { useActiveSpaceId } from "@/lib/spaces/use-active-space-id"
import type {
  CurrentSpace,
  InvitationPreview,
  MyInvitation,
  SpaceMembers,
} from "@/lib/spaces/types"

/** The active space and what I may do in it. Disabled until there is one. */
export function useCurrentSpace() {
  const spaceId = useActiveSpaceId()

  return useQuery({
    queryKey: queryKeys.current(spaceId),
    queryFn: (): Promise<CurrentSpace> => unwrap(api.api.spaces.current.$get()),
    enabled: spaceId !== null,
  })
}

/** Members (with their access) and pending invitations of the active space. */
export function useSpaceMembers() {
  const spaceId = useActiveSpaceId()

  return useQuery({
    queryKey: queryKeys.members(spaceId),
    queryFn: (): Promise<SpaceMembers> => unwrap(api.api.spaces.members.$get()),
    enabled: spaceId !== null,
  })
}

/** What better-auth answers for each space I belong to (types only). */
type MySpace = NonNullable<
  Awaited<ReturnType<typeof authClient.organization.list>>["data"]
>[number]

/**
 * Every space I belong to, for the switcher. The same endpoint as
 * `authClient.organization.list()`, called with plain `fetch`: the header
 * mounts this on every page, and the auth client is a chunk of its own that
 * the shell must not have to load.
 */
export function useMySpaces() {
  return useQuery({
    queryKey: queryKeys.mySpaces,
    queryFn: (): Promise<MySpace[]> =>
      unwrap(
        fetch("/api/auth/organization/list", {
          credentials: "same-origin",
          headers: { Accept: "application/json" },
        })
      ),
  })
}

/** Invitations to me that can still be answered (pending, not expired). */
export function useMyInvitations() {
  return useQuery({
    queryKey: queryKeys.myInvitations,
    queryFn: async (): Promise<MyInvitation[]> => {
      const { invitations } = await unwrap(api.api.account.invitations.$get())
      return invitations
    },
    select: (invitations) =>
      invitations.filter(
        (invitation) => new Date(invitation.expiresAt).getTime() > Date.now()
      ),
  })
}

/** What the public invite page shows. Works signed in or out. */
export function useInvitationPreview(invitationId: string) {
  return useQuery({
    queryKey: queryKeys.invitation(invitationId),
    queryFn: (): Promise<InvitationPreview> =>
      unwrap(api.api.invitations[":id"].$get({ param: { id: invitationId } })),
    // Someone may open the link twice; the status must be current.
    staleTime: 0,
  })
}

/** Whether `me` may do `action` on `resource` (the owner may do anything). */
export function can<R extends PermissionResource>(
  me: CurrentSpace["me"] | undefined,
  resource: R,
  action: PermissionAction<R>
): boolean {
  if (!me) return false
  if (me.isOwner) return true
  return me.permissions[resource]?.includes(action) ?? false
}

/** `can` for the active space; false while it loads. */
export function useCan<R extends PermissionResource>(
  resource: R,
  action: PermissionAction<R>
): boolean {
  const { data } = useCurrentSpace()
  return can(data?.me, resource, action)
}
