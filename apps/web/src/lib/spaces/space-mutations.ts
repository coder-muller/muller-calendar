import { useMutation, useQueryClient } from "@tanstack/react-query"

import { api, unwrap, unwrapAuth } from "@/lib/api"
import { authClient } from "@/lib/auth/client"
import { queryKeys } from "@/lib/query-keys"
import { useRefreshSpaces } from "@/lib/spaces/refresh"
import type { TransferAfter } from "@/lib/spaces/types"

/**
 * better-auth requires a slug; the server only fills it in when absent, so we
 * send a readable, unique one and the user never sees it.
 */
export function makeSlug(name: string) {
  const base = name
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)

  return `${base || "espaco"}-${crypto.randomUUID().slice(0, 8)}`
}

/**
 * Makes `nextSpaceId` the active space, or none. The server already moved
 * the session when it could; this makes the result certain.
 */
async function activate(nextSpaceId: string | null) {
  await unwrapAuth(
    authClient.organization.setActive({ organizationId: nextSpaceId })
  )
}

/** Creates a space; it becomes the active one at once. */
export function useCreateSpace() {
  const refresh = useRefreshSpaces()

  return useMutation({
    mutationFn: (input: { name: string; logo?: string | null }) =>
      unwrapAuth(
        authClient.organization.create({
          name: input.name,
          slug: makeSlug(input.name),
          ...(input.logo ? { logo: input.logo } : {}),
        })
      ),
    onSuccess: () => refresh(),
  })
}

/** Name and/or logo of the active space (needs `organization.update`). */
export function useUpdateSpace() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: { name?: string; logo?: string }) =>
      unwrapAuth(authClient.organization.update({ data: input })),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.spaceScope }),
        queryClient.invalidateQueries({ queryKey: queryKeys.mySpaces }),
      ]),
  })
}

/** Switches the active space. Callers navigate afterwards (usually to /app). */
export function useSetActiveSpace() {
  const refresh = useRefreshSpaces()

  return useMutation({
    mutationFn: (input: { spaceId: string }) => activate(input.spaceId),
    onSuccess: () => refresh(),
  })
}

/**
 * Accepts an invitation from the inbox or the invite page. The server only
 * activates the new space when I had none, so use `useSetActiveSpace` for
 * "Abrir espaço".
 */
export function useAcceptInvitation() {
  const refresh = useRefreshSpaces()

  return useMutation({
    mutationFn: (input: { invitationId: string }) =>
      unwrapAuth(
        authClient.organization.acceptInvitation({
          invitationId: input.invitationId,
        })
      ),
    onSuccess: () => refresh(),
  })
}

export function useRejectInvitation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: { invitationId: string }) =>
      unwrapAuth(
        authClient.organization.rejectInvitation({
          invitationId: input.invitationId,
        })
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.myInvitations }),
  })
}

/** Leaves a space (not allowed for its owner, who must transfer it). */
export function useLeaveSpace() {
  const refresh = useRefreshSpaces()

  return useMutation({
    mutationFn: (input: { spaceId: string }) =>
      unwrapAuth(
        authClient.organization.leave({ organizationId: input.spaceId })
      ),
    // With another space left, the guards activate it; with none, onboarding.
    onSuccess: () => refresh(),
  })
}

/** Deletes the active space (owner only), after the e-mailed code. */
export function useDeleteSpace() {
  const refresh = useRefreshSpaces()

  return useMutation({
    mutationFn: async (input: { confirmName: string; code: string }) => {
      const result = await unwrap(
        api.api.spaces.current.$delete({ json: input })
      )
      await activate(result.nextSpaceId)
      return result
    },
    onSuccess: () => refresh(),
  })
}

/**
 * Hands the active space to another member, after the e-mailed code. `after`
 * says what happens to me: keep a role, or leave.
 */
export function useTransferOwnership() {
  const refresh = useRefreshSpaces()

  return useMutation({
    mutationFn: async (input: {
      memberId: string
      after: TransferAfter
      code: string
    }) => {
      const result = await unwrap(
        api.api.spaces["transfer-ownership"].$post({ json: input })
      )
      // Left: the active space is gone from my list, move to the next one.
      if (result.left) await activate(result.nextSpaceId)
      return result
    },
    onSuccess: () => refresh(),
  })
}
