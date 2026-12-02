import type { PermissionAction, PermissionResource } from "api/spaces-shared"
import { useQuery } from "@tanstack/react-query"

import { api, unwrap, unwrapAuth } from "@/lib/api"
import { authClient } from "@/lib/auth/client"
import { queryKeys } from "@/lib/query-keys"
import { useActiveSpaceId } from "@/lib/spaces/use-active-space-id"
import type {
  CurrentSpace,
  InvitationPreview,
  SpaceMembers,
  SpaceRoles,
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

/** Members and pending (not expired) invitations of the active space. */
export function useSpaceMembers() {
  const spaceId = useActiveSpaceId()

  return useQuery({
    queryKey: queryKeys.members(spaceId),
    queryFn: (): Promise<SpaceMembers> => unwrap(api.api.spaces.members.$get()),
    enabled: spaceId !== null,
  })
}

/** Roles (with `assignable` for me) and the permission catalog. */
export function useSpaceRoles() {
  const spaceId = useActiveSpaceId()

  return useQuery({
    queryKey: queryKeys.roles(spaceId),
    queryFn: (): Promise<SpaceRoles> => unwrap(api.api.spaces.roles.$get()),
    enabled: spaceId !== null,
  })
}

/** Every space I belong to, for the switcher. */
export function useMySpaces() {
  return useQuery({
    queryKey: queryKeys.mySpaces,
    queryFn: () => unwrapAuth(authClient.organization.list()),
  })
}

/** Invitations to me that can still be answered (pending, not expired). */
export function useMyInvitations() {
  return useQuery({
    queryKey: queryKeys.myInvitations,
    queryFn: () => unwrapAuth(authClient.organization.listUserInvitations()),
    select: (invitations) =>
      invitations.filter(
        (invitation) =>
          invitation.status === "pending" &&
          new Date(invitation.expiresAt).getTime() > Date.now()
      ),
  })
}

/** What the public invite page shows. Works signed in or out. */
export function useInvitationPreview(invitationId: string) {
  return useQuery({
    queryKey: ["invitation", invitationId] as const,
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

/** An invitation addressed to my e-mail, as `listUserInvitations` returns it. */
export type MyInvitation = NonNullable<
  ReturnType<typeof useMyInvitations>["data"]
>[number]
