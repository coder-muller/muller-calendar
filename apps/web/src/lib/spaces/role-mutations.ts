import { useMutation, useQueryClient } from "@tanstack/react-query"

import { api, unwrap } from "@/lib/api"
import { queryKeys } from "@/lib/query-keys"
import { useActiveSpaceId } from "@/lib/spaces/use-active-space-id"
import type { PermissionMap } from "@/lib/spaces/types"
import type { RoleCalendarAccess } from "api/spaces-shared"

/** A role change can alter labels in the members list and my own rights. */
function useInvalidateRoles() {
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()

  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.roles(spaceId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.members(spaceId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.current(spaceId) }),
      // Permissions changed: canEdit/canDelete on calendars and events. This
      // tab skips its own realtime echo, so it refreshes them itself.
      queryClient.invalidateQueries({ queryKey: queryKeys.calendars(spaceId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.events(spaceId) }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.eventSearches(spaceId),
      }),
    ])
}

export function useCreateRole() {
  const invalidate = useInvalidateRoles()

  return useMutation({
    mutationFn: async (input: {
      label: string
      permissions: PermissionMap
      calendarAccess: RoleCalendarAccess
    }) => (await unwrap(api.api.spaces.roles.$post({ json: input }))).role,
    onSuccess: () => invalidate(),
  })
}

/** `id` is `SpaceRole.id` (never the owner role, whose id is null). */
export function useUpdateRole() {
  const invalidate = useInvalidateRoles()

  return useMutation({
    mutationFn: (input: {
      id: string
      label?: string
      permissions?: PermissionMap
      calendarAccess?: RoleCalendarAccess
    }) => {
      const { id, ...json } = input
      return unwrap(api.api.spaces.roles[":id"].$patch({ param: { id }, json }))
    },
    onSuccess: () => invalidate(),
  })
}

/** Only the space owner may rename the owner role (403 otherwise). */
export function useRenameOwnerRole() {
  const invalidate = useInvalidateRoles()

  return useMutation({
    mutationFn: async (input: { label: string }) =>
      (await unwrap(api.api.spaces.roles.owner.$patch({ json: input }))).role,
    onSuccess: () => invalidate(),
  })
}

/** Fails with `ROLE_IN_USE`; see `apiErrorMessage`. */
export function useDeleteRole() {
  const invalidate = useInvalidateRoles()

  return useMutation({
    mutationFn: (input: { id: string }) =>
      unwrap(api.api.spaces.roles[":id"].$delete({ param: { id: input.id } })),
    onSuccess: () => invalidate(),
  })
}
