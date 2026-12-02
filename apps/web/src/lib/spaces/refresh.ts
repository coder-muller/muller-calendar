import { useCallback } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { useRouter } from "@tanstack/react-router"

import { invalidateSession } from "@/lib/auth/session"
import { queryKeys } from "@/lib/query-keys"

/**
 * Call after anything that changes which space is active or which spaces I
 * belong to (create, switch, accept, leave, delete, transfer). It forgets the
 * cached session, re-runs the route guards (a user left with no space lands
 * on onboarding, one who just got a space leaves it) and refreshes every
 * query that depends on the space. Resolves when the guards have run.
 */
export function useRefreshSpaces() {
  const queryClient = useQueryClient()
  const router = useRouter()

  return useCallback(async () => {
    invalidateSession()
    await router.invalidate()
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.spaceScope }),
      queryClient.invalidateQueries({ queryKey: queryKeys.mySpaces }),
      queryClient.invalidateQueries({ queryKey: queryKeys.myInvitations }),
      queryClient.invalidateQueries({ queryKey: queryKeys.ownedSpaces }),
    ])
  }, [queryClient, router])
}
