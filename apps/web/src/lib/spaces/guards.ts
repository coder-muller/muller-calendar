import { redirect } from "@tanstack/react-router"

import { api, isApiError, unwrap } from "@/lib/api"
import { queryClient } from "@/lib/query-client"
import { queryKeys } from "@/lib/query-keys"
import { can } from "@/lib/spaces/queries"
import type { CurrentSpace, SpaceRoles } from "@/lib/spaces/types"

/**
 * For route guards: sends a member without `ac:read` back to the app instead
 * of rendering a screen that would only answer 403. Shares the query cache
 * with the screens, so the answer is not fetched twice. Loaded on demand
 * (`import()`), because the guards live in the entry chunk and the query
 * layer must not.
 */
export async function requireRolesAccess(spaceId: string | null) {
  // The roles screen needs this next; start it now, in parallel with the
  // access check, instead of after the screen mounts. Same key and fetcher as
  // `useSpaceRoles`, so the screen reads this very request. Never awaited:
  // `prefetchQuery` does not throw, and the screen shows its own error state.
  if (spaceId !== null) {
    void queryClient.prefetchQuery({
      queryKey: queryKeys.roles(spaceId),
      queryFn: (): Promise<SpaceRoles> => unwrap(api.api.spaces.roles.$get()),
    })
  }

  await requireAccess(spaceId, (me) => can(me, "ac", "read"))
}

/**
 * The same for the audit log: without `audit:read` the screen would only
 * answer 403, so the member goes back to the app.
 */
export async function requireAuditAccess(spaceId: string | null) {
  await requireAccess(spaceId, (me) => can(me, "audit", "read"))
}

async function requireAccess(
  spaceId: string | null,
  allowed: (me: CurrentSpace["me"]) => boolean
) {
  let current: CurrentSpace
  try {
    current = await queryClient.ensureQueryData({
      queryKey: queryKeys.current(spaceId),
      queryFn: (): Promise<CurrentSpace> =>
        unwrap(api.api.spaces.current.$get()),
    })
  } catch (error) {
    // A 4xx (the space is gone from under me) is the shell's recovery to
    // handle; only a failed request is an error here.
    if (isApiError(error) && error.status >= 400 && error.status < 500) return
    throw error
  }

  if (!allowed(current.me)) {
    throw redirect({ to: "/calendar", replace: true })
  }
}
