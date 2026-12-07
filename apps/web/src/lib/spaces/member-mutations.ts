import { useCallback, useRef, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import type { AccessPresetKey, MemberAccess } from "api/spaces-shared"

import { api, apiErrorMessage, unwrap, unwrapAuth } from "@/lib/api"
import { authClient } from "@/lib/auth/client"
import { queryKeys } from "@/lib/query-keys"
import { useRefreshSpaces } from "@/lib/spaces/refresh"
import { toast } from "@/lib/toast"
import { useActiveSpaceId } from "@/lib/spaces/use-active-space-id"
import type {
  ConfirmationProof,
  TransferAfter,
  InviteResult,
  SpaceMembers,
} from "@/lib/spaces/types"

/** What a members/invitations change refreshes: the list, my rights, calendars. */
function useInvalidateMembers() {
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()

  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.members(spaceId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.current(spaceId) }),
      // A removed member takes their private calendars and events with them.
      // This tab skips its own realtime echo, so it refreshes them itself.
      queryClient.invalidateQueries({ queryKey: queryKeys.calendars(spaceId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.events(spaceId) }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.eventSearches(spaceId),
      }),
    ])
}

/**
 * Invites up to MAX_INVITE_EMAILS e-mails with one starting access (a preset).
 * Resolves with one result per e-mail (`invited`, `already_member`,
 * `already_invited`, `invalid`): a partial success is still a resolved call.
 */
export function useInviteMembers() {
  const invalidate = useInvalidateMembers()

  return useMutation({
    mutationFn: async (input: {
      emails: string[]
      preset: AccessPresetKey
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

type SaveChain = {
  /** The last access the server confirmed: where a failure rolls back to. */
  confirmed: MemberAccess
  /** The newest wanted access, not sent yet. */
  queued: MemberAccess | null
  running: boolean
}

/**
 * Changes save the moment they are made. `update` shows the new access at
 * once (the members cache), then sends it. Saves of one member go out one at
 * a time and only the newest wanted state is sent after one in flight, so
 * rapid toggles never race and the last one wins. A failure rolls the member
 * back to the last confirmed access and says why.
 *
 * `savedVersion(memberId)` counts the saves that succeeded: it drives the
 * "Salvo" indicator.
 */
export function useUpdateMemberAccess() {
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()
  const chains = useRef(new Map<string, SaveChain>())
  const [saved, setSaved] = useState<Record<string, number>>({})

  const update = useCallback(
    async (memberId: string, next: MemberAccess) => {
      const key = queryKeys.members(spaceId)

      function show(access: MemberAccess) {
        queryClient.setQueryData<SpaceMembers>(key, (data) =>
          data
            ? {
                ...data,
                members: data.members.map((member) =>
                  member.id === memberId ? { ...member, access } : member
                ),
              }
            : data
        )
      }

      async function drain(chain: SaveChain) {
        chain.running = true
        try {
          while (chain.queued) {
            const sending = chain.queued
            chain.queued = null
            try {
              // Saves of one member must go out one after another.
              // oxlint-disable-next-line no-await-in-loop
              await unwrap(
                api.api.spaces.members[":memberId"].access.$put({
                  param: { memberId },
                  json: {
                    permissions: sending.permissions,
                    calendarAccess: sending.calendarAccess,
                  },
                })
              )
              chain.confirmed = sending
            } catch (error) {
              chain.queued = null
              show(chain.confirmed)
              const message = apiErrorMessage(
                error,
                "Não foi possível salvar o acesso. Tente novamente."
              )
              if (message) toast.error(message)
              return
            }
          }
          setSaved((current) => ({
            ...current,
            [memberId]: (current[memberId] ?? 0) + 1,
          }))
        } finally {
          chain.running = false
          chains.current.delete(memberId)
          // The server may have sanitized what was sent: read it back.
          void queryClient.invalidateQueries({ queryKey: key })
        }
      }

      // A refetch landing now would overwrite the new state with the old one.
      // Everything after this await is synchronous, so saves queue in order.
      await queryClient.cancelQueries({ queryKey: key })

      let chain = chains.current.get(memberId)
      if (!chain) {
        const current = queryClient
          .getQueryData<SpaceMembers>(key)
          ?.members.find((member) => member.id === memberId)?.access
        if (!current) return
        chain = { confirmed: current, queued: null, running: false }
        chains.current.set(memberId, chain)
      }

      show(next)
      chain.queued = next
      if (!chain.running) void drain(chain)
    },
    [queryClient, spaceId]
  )

  const savedVersion = useCallback(
    (memberId: string) => saved[memberId] ?? 0,
    [saved]
  )

  return { update, savedVersion }
}

/**
 * Hands the active space to another member, after the e-mailed code or a
 * passkey. `after` says what happens to me: keep full access, or leave.
 */
export function useTransferOwnership() {
  const refresh = useRefreshSpaces()

  return useMutation({
    mutationFn: async (
      input: {
        memberId: string
        after: TransferAfter
      } & ConfirmationProof
    ) => {
      const result = await unwrap(
        api.api.spaces["transfer-ownership"].$post({ json: input })
      )
      // The transfer is done on the server: refresh whatever happens next.
      try {
        // Left: the active space is gone from my list, move to the next one.
        if (result.left) {
          await unwrapAuth(
            authClient.organization.setActive({
              organizationId: result.nextSpaceId,
            })
          )
        }
      } finally {
        await refresh()
      }
      return result
    },
  })
}
