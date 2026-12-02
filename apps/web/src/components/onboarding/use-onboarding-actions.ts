import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"

import { unwrapAuth } from "@/lib/api"
import { authClient } from "@/lib/auth/client"
import { invalidateSession } from "@/lib/auth/session"
import { queryKeys } from "@/lib/query-keys"
import { makeSlug } from "@/lib/spaces/space-mutations"

/**
 * What onboarding changes behind the scenes, WITHOUT `useRefreshSpaces`:
 * that hook re-runs the route guards, and a guard that finds a space on
 * /onboarding sends the person to /app, cutting the flow short. Here the
 * session is forgotten and the next navigation (which carries `?step=invite`
 * or goes to /app) is what runs the guards.
 */
function useRefreshQueries() {
  const queryClient = useQueryClient()

  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.spaceScope }),
      queryClient.invalidateQueries({ queryKey: queryKeys.mySpaces }),
      queryClient.invalidateQueries({ queryKey: queryKeys.myInvitations }),
    ])
}

/** Creates the first space, makes it active and moves to the invite step. */
export function useCreateFirstSpace() {
  const navigate = useNavigate()
  const refresh = useRefreshQueries()

  return useMutation({
    mutationFn: async (input: { name: string; logo: string }) => {
      const space = await unwrapAuth(
        authClient.organization.create({
          name: input.name,
          slug: makeSlug(input.name),
          ...(input.logo ? { logo: input.logo } : {}),
        })
      )
      await unwrapAuth(
        authClient.organization.setActive({ organizationId: space.id })
      )
      return space
    },
    onSuccess: async () => {
      invalidateSession()
      await navigate({ to: "/onboarding", search: { step: "invite" } })
      await refresh()
    },
  })
}

/** Accepts an invitation and activates its space. Navigation is the caller's. */
export function useJoinSpace() {
  return useMutation({
    mutationFn: async (input: { invitationId: string }) => {
      const { invitation } = await unwrapAuth(
        authClient.organization.acceptInvitation({
          invitationId: input.invitationId,
        })
      )
      await unwrapAuth(
        authClient.organization.setActive({
          organizationId: invitation.organizationId,
        })
      )
      invalidateSession()
      return invitation
    },
  })
}

/** Leaves onboarding for the app, with fresh data. */
export function useFinishOnboarding() {
  const navigate = useNavigate()
  const refresh = useRefreshQueries()

  return async () => {
    invalidateSession()
    await navigate({ to: "/app", replace: true })
    await refresh()
  }
}
