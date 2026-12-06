import { useRef } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"

import { unwrapAuth } from "@/lib/api"
import { authClient } from "@/lib/auth/client"
import { invalidateSession } from "@/lib/auth/session"
import { queryKeys } from "@/lib/query-keys"
import { uploadFirstLogo } from "@/lib/spaces/logo-api"
import { makeSlug } from "@/lib/spaces/space-mutations"

/**
 * What onboarding changes behind the scenes, WITHOUT `useRefreshSpaces`:
 * that hook re-runs the route guards, and a guard that finds a space on
 * /onboarding sends the person to /app, cutting the flow short. Here the
 * session is forgotten and the next navigation (which carries `?step=calendar`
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

/**
 * Creates the first space, makes it active and moves to the calendar step.
 * Retry-safe: once the space exists its id is remembered, so a retry after a
 * failed activation only activates it and never creates a second space.
 */
export function useCreateFirstSpace() {
  const navigate = useNavigate()
  const refresh = useRefreshQueries()
  const createdId = useRef<string | null>(null)
  const logoTried = useRef(false)

  const create = useMutation({
    mutationFn: async (input: {
      name: string
      logo: string
      logoBlob?: Blob | null
    }) => {
      let spaceId = createdId.current

      if (spaceId === null) {
        const space = await unwrapAuth(
          authClient.organization.create({
            name: input.name,
            slug: makeSlug(input.name),
            ...(input.logo ? { logo: input.logo } : {}),
          })
        )
        spaceId = space.id
        createdId.current = spaceId
      }

      await unwrapAuth(
        authClient.organization.setActive({ organizationId: spaceId })
      )

      // The picture the person chose goes up now that the space is active; if
      // it fails the space keeps its drawn logo and the caller says so.
      let logoSent = true
      if (input.logoBlob && !logoTried.current) {
        logoTried.current = true
        logoSent = await uploadFirstLogo(input.logoBlob, spaceId)
      }
      return { id: spaceId, logoSent }
    },
    onSuccess: async () => {
      invalidateSession()
      await navigate({ to: "/onboarding", search: { step: "calendar" } })
      await refresh()
    },
  })

  /** Once the space exists, the next try only activates it. Read in handlers. */
  return { create, wasCreated: () => createdId.current !== null }
}

/**
 * Accepts an invitation and activates its space. Navigation is the caller's.
 * Retry-safe: an accepted invitation is remembered, so a retry after a failed
 * activation only activates (accepting twice would fail).
 */
export function useJoinSpace() {
  const queryClient = useQueryClient()
  const accepted = useRef(new Map<string, string>())

  return useMutation({
    mutationFn: async (input: { invitationId: string }) => {
      let spaceId = accepted.current.get(input.invitationId)

      if (spaceId === undefined) {
        const { invitation } = await unwrapAuth(
          authClient.organization.acceptInvitation({
            invitationId: input.invitationId,
          })
        )
        spaceId = invitation.organizationId
        accepted.current.set(input.invitationId, spaceId)
      }

      await unwrapAuth(
        authClient.organization.setActive({ organizationId: spaceId })
      )
      invalidateSession()

      // Not awaited: the list must not refetch (and reshuffle the step) before
      // the caller has moved on to "joined".
      void queryClient.invalidateQueries({ queryKey: queryKeys.myInvitations })
      void queryClient.invalidateQueries({
        queryKey: queryKeys.invitation(input.invitationId),
      })
      return { spaceId }
    },
  })
}

/** Leaves onboarding for the app, with fresh data. */
export function useFinishOnboarding() {
  const navigate = useNavigate()
  const refresh = useRefreshQueries()

  return async () => {
    invalidateSession()
    await navigate({ to: "/calendar", replace: true })
    await refresh()
  }
}
