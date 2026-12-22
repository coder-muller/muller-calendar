import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { signOut } from "@/features/auth/finish"
import { api, unwrap, unwrapAuth } from "@/lib/api"
import { authClient } from "@/lib/auth"
import { queryKeys } from "@/lib/query-keys"

/** What the server e-mails a code for; the code is scoped to the action. */
export type ConfirmationAction =
  | "delete-account"
  | "delete-space"
  | "transfer-ownership"

/** Re-reads the session (my name lives there) and every space query (members show it). */
function useRefreshUser() {
  const queryClient = useQueryClient()
  return async () => {
    await authClient.getSession({ query: { disableCookieCache: true } })
    await queryClient.invalidateQueries({ queryKey: queryKeys.spaceScope })
  }
}

/** My open sessions, this device first, each flagged with `isCurrent`. */
export function useSessions() {
  const { data: session } = authClient.useSession()
  const currentId = session?.session.id
  return useQuery({
    queryKey: queryKeys.sessions,
    queryFn: () => unwrapAuth(authClient.listSessions()),
    select: (sessions) =>
      sessions
        .map((item) => ({ ...item, isCurrent: item.id === currentId }))
        .toSorted(
          (a, b) =>
            Number(b.isCurrent) - Number(a.isCurrent) ||
            new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
        ),
  })
}

/** `token` comes from the `useSessions` rows. */
export function useRevokeSession() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { token: string }) =>
      unwrapAuth(authClient.revokeSession(input)),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.sessions }),
  })
}

export function useRevokeOtherSessions() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => unwrapAuth(authClient.revokeOtherSessions()),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.sessions }),
  })
}

export function useUpdateName() {
  const refresh = useRefreshUser()
  return useMutation({
    mutationFn: (input: { name: string }) =>
      unwrapAuth(authClient.updateUser({ name: input.name })),
    onSuccess: () => refresh(),
  })
}

/** A wrong current password fails with `INVALID_PASSWORD`. */
export function useChangePassword() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: {
      currentPassword: string
      newPassword: string
      revokeOtherSessions: boolean
    }) => unwrapAuth(authClient.changePassword(input)),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.sessions }),
  })
}

/**
 * E-mails a 6-digit code for a destructive action. Asking again within the
 * cooldown fails with `COOLDOWN` (`retryAfter` has the seconds left).
 */
export function useConfirmationCode() {
  return useMutation({
    mutationFn: (input: { action: ConfirmationAction }) =>
      unwrap(api.api.account["confirmation-code"].$post({ json: input })),
  })
}

async function fetchOwnedSpaces() {
  return (await unwrap(api.api.account["owned-spaces"].$get())).spaces
}

export type OwnedSpace = Awaited<ReturnType<typeof fetchOwnedSpaces>>[number]

/** Spaces I own, with who could take each over: the delete-account plan. */
export function useOwnedSpaces() {
  return useQuery({
    queryKey: queryKeys.ownedSpaces,
    queryFn: fetchOwnedSpaces,
    // Members come and go: the plan must be judged on what is true now.
    staleTime: 0,
  })
}

export type AccountDeletionStep =
  | { spaceId: string; action: "transfer"; memberId: string }
  | { spaceId: string; action: "delete" }

/**
 * Deletes the account after the e-mailed code. `plan` must cover every owned
 * space (`PLAN_INCOMPLETE` otherwise). On success the session is gone:
 * nothing of the account stays on the device.
 */
export function useDeleteAccount() {
  return useMutation({
    mutationFn: async (input: {
      plan: AccountDeletionStep[]
      code: string
    }) => {
      const result = await unwrap(api.api.account.$delete({ json: input }))
      await signOut().catch(() => undefined)
      return result
    },
  })
}
