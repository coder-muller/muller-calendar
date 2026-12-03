import { useCallback } from "react"
import { getRouteApi, useRouter } from "@tanstack/react-router"

import { invalidateSession } from "@/lib/auth/session"
import { DEFAULT_AFTER_SIGN_IN } from "@/lib/auth/safe-next"

const authRoute = getRouteApi("/_auth")

/**
 * Drops any query cache left by a previous user. The auth pages render
 * outside the query provider (they never fetch through it), so the shared
 * client is imported here, on demand, instead of read from context: the
 * signed-in app needs that module next anyway.
 */
async function clearQueryCache() {
  const { queryClient } = await import("@/lib/query-client")
  await queryClient.cancelQueries()
  queryClient.clear()
}

/**
 * After a successful sign-in or verification: forget the cached (signed-out)
 * session and any query cache left by a previous user, then replace this page
 * with `next`. The promise settles once the destination has loaded, so the
 * caller's pending state lasts until then.
 */
export function useFinishSignIn() {
  const router = useRouter()
  const next = authRoute.useSearch({ select: (search) => search.next })

  return useCallback(async () => {
    invalidateSession()
    // Nothing of a previous user may be served to, or fetched for, this one.
    await clearQueryCache()
    await router.navigate({
      href: next ?? DEFAULT_AFTER_SIGN_IN,
      replace: true,
    })
  }, [router, next])
}
