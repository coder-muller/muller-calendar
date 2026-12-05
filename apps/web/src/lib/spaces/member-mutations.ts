import { useMutation, useQueryClient } from "@tanstack/react-query"

import { api, unwrap } from "@/lib/api"
import { queryKeys } from "@/lib/query-keys"
import { useActiveSpaceId } from "@/lib/spaces/use-active-space-id"
import type { InviteResult } from "@/lib/spaces/types"

/** What a members/invitations change refreshes: the list, role counts, my rights. */
function useInvalidateMembers() {
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()

  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.members(spaceId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.roles(spaceId) }),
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

/**
 * Invites up to MAX_INVITE_EMAILS e-mails with one role. Resolves with one
 * result per e-mail (`invited`, `already_member`, `already_invited`,
 * `invalid`): a partial success is still a resolved call.
 */
export function useInviteMembers() {
  const invalidate = useInvalidateMembers()

  return useMutation({
    mutationFn: async (input: {
      emails: string[]
      role: string
    }): Promise<InviteResult[]> => {
      const { results } = await unwrap(
        api.api.spaces.invitations.$post({ json: input })
      )
      return results
    },
    onSuccess: () => invalidate(),
  })
}

/** Renews the expiry and sends the e-mail again. */
export function useResendInvitation() {
  const invalidate = useInvalidateMembers()

  return useMutation({
    mutationFn: (input: { invitationId: string }) =>
      unwrap(
        api.api.spaces.invitations[":id"].resend.$post({
          param: { id: input.invitationId },
        })
      ),
    onSuccess: () => invalidate(),
  })
}

export function useCancelInvitation() {
  const invalidate = useInvalidateMembers()

  return useMutation({
    mutationFn: (input: { invitationId: string }) =>
      unwrap(
        api.api.spaces.invitations[":id"].$delete({
          param: { id: input.invitationId },
        })
      ),
    onSuccess: () => invalidate(),
  })
}

/** `role` is the role key from `useSpaceRoles` (`SpaceRole.role`). */
export function useChangeMemberRole() {
  const invalidate = useInvalidateMembers()

  return useMutation({
    mutationFn: (input: { memberId: string; role: string }) =>
      unwrap(
        api.api.spaces.members[":memberId"].$patch({
          param: { memberId: input.memberId },
          json: { role: input.role },
        })
      ),
    onSuccess: () => invalidate(),
  })
}

export function useRemoveMember() {
  const invalidate = useInvalidateMembers()

  return useMutation({
    mutationFn: (input: { memberId: string }) =>
      unwrap(
        api.api.spaces.members[":memberId"].$delete({
          param: { memberId: input.memberId },
        })
      ),
    onSuccess: () => invalidate(),
  })
}
