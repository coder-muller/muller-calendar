import { useEffect, useRef } from "react"

import { apiErrorMessage, isApiError, unwrapAuth } from "@/lib/api"
import { authClient } from "@/lib/auth/lazy-client"
import { useCurrentSpace } from "@/lib/spaces/queries"
import { useRefreshSpaces } from "@/lib/spaces/refresh"
import { toast } from "@/lib/toast"

/** The session points at a space I no longer belong to (removed, or deleted). */
const STALE_SPACE_CODES = new Set(["NO_ACTIVE_SPACE", "FORBIDDEN", "NOT_FOUND"])

/**
 * If the active space is gone from under me (the owner removed me or deleted
 * it while I was away), clear it from the session and re-run the guards: they
 * activate another space I belong to, or send me to onboarding.
 */
export function useSpaceRecovery() {
  const { error } = useCurrentSpace()
  const refresh = useRefreshSpaces()
  const running = useRef(false)

  const stale = isApiError(error) && STALE_SPACE_CODES.has(error.code)

  useEffect(() => {
    if (!stale || running.current) return
    running.current = true

    void (async () => {
      try {
        await unwrapAuth(
          authClient.organization.setActive({ organizationId: null })
        )
        await refresh()
      } catch (failure) {
        toast.error(
          apiErrorMessage(
            failure,
            "Não foi possível voltar para seus espaços. Atualize a página."
          )
        )
      } finally {
        running.current = false
      }
    })()
  }, [stale, refresh])
}
