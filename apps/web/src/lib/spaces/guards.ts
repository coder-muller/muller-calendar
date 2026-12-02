import { redirect } from "@tanstack/react-router"

import { api, isApiError, unwrap } from "@/lib/api"
import { queryClient } from "@/lib/query-client"
import { queryKeys } from "@/lib/query-keys"
import { can } from "@/lib/spaces/queries"
import type { CurrentSpace } from "@/lib/spaces/types"

/**
 * For route guards: sends a member without `ac:read` back to the app instead
 * of rendering a screen that would only answer 403. Shares the query cache
 * with the screens, so the answer is not fetched twice. Loaded on demand
 * (`import()`), because the guards live in the entry chunk and the query
 * layer must not.
 */
export async function requireRolesAccess(spaceId: string | null) {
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

  if (!can(current.me, "ac", "read")) {
    throw redirect({ to: "/app", replace: true })
  }
}
