import { randomLogoSeed } from "api/spaces-shared"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { api, unwrap, unwrapAuth } from "@/lib/api"
import { authClient, getActiveSpaceId } from "@/lib/auth"
import { queryKeys } from "@/lib/query-keys"

/** The active space id of this device's session (null before the first space). */
export function useActiveSpaceId(): string | null {
  const { data } = authClient.useSession()
  return getActiveSpaceId(data)
}

/** Re-reads the session (the active space lives there) and every space query. */
export function useRefreshSpaces() {
  const queryClient = useQueryClient()
  return async () => {
    await authClient.getSession({ query: { disableCookieCache: true } })
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.spaceScope }),
      queryClient.invalidateQueries({ queryKey: queryKeys.mySpaces }),
      queryClient.invalidateQueries({ queryKey: queryKeys.myInvitations }),
    ])
  }
}

export function useCurrentSpace() {
  const spaceId = useActiveSpaceId()
  return useQuery({
    queryKey: queryKeys.current(spaceId),
    queryFn: () => unwrap(api.api.spaces.current.$get()),
    enabled: spaceId !== null,
  })
}

export function useMySpaces() {
  return useQuery({
    queryKey: queryKeys.mySpaces,
    queryFn: () => unwrapAuth(authClient.organization.list()),
  })
}

export function useMyInvitations() {
  return useQuery({
    queryKey: queryKeys.myInvitations,
    queryFn: async () =>
      (await unwrap(api.api.account.invitations.$get())).invitations,
    select: (list) =>
      list.filter((item) => new Date(item.expiresAt).getTime() > Date.now()),
  })
}

/** A readable, unique slug the person never sees (better-auth requires one). */
function makeSlug(name: string) {
  const base = name
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
  return `${base || "espaco"}-${randomLogoSeed()}`
}

export function useCreateSpace() {
  const refresh = useRefreshSpaces()
  return useMutation({
    mutationFn: (input: { name: string }) =>
      unwrapAuth(
        authClient.organization.create({
          name: input.name,
          slug: makeSlug(input.name),
        })
      ),
    onSuccess: () => refresh(),
  })
}

export function useSetActiveSpace() {
  const refresh = useRefreshSpaces()
  return useMutation({
    mutationFn: (input: { spaceId: string }) =>
      unwrapAuth(
        authClient.organization.setActive({ organizationId: input.spaceId })
      ),
    onSuccess: () => refresh(),
  })
}

export function useAcceptInvitation() {
  const refresh = useRefreshSpaces()
  return useMutation({
    mutationFn: async (input: { invitationId: string; spaceId: string }) => {
      await unwrapAuth(
        authClient.organization.acceptInvitation({
          invitationId: input.invitationId,
        })
      )
      await unwrapAuth(
        authClient.organization.setActive({ organizationId: input.spaceId })
      )
    },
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
