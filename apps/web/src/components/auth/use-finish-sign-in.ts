import { useCallback } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { getRouteApi, useRouter } from "@tanstack/react-router"

import { invalidateSession } from "@/lib/auth/session"
import { DEFAULT_AFTER_SIGN_IN } from "@/lib/auth/safe-next"

const authRoute = getRouteApi("/_auth")

/**
 * After a successful sign-in or verification: forget the cached (signed-out)
 * session and any query cache left by a previous user, then replace this page
 * with `next`. The promise settles once the
 * destination has loaded, so the caller's pending state lasts until then.
 */
export function useFinishSignIn() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const next = authRoute.useSearch({ select: (search) => search.next })

  return useCallback(async () => {
    invalidateSession()
    // Nothing of a previous user may be served to, or fetched for, this one.
    await queryClient.cancelQueries()
    queryClient.clear()
    await router.navigate({
      href: next ?? DEFAULT_AFTER_SIGN_IN,
      replace: true,
    })
  }, [router, queryClient, next])
}
