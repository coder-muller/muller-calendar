import { useCallback, useState } from "react"
import { authErrorMessage, NETWORK_ERROR } from "web/auth/error-messages"

type AuthError = {
  code?: string | undefined
  status: number
  message?: string | undefined
}
type AuthResult = { error: AuthError | null }

/**
 * Runs one better-auth call with a pending flag and pt-BR error copy (the
 * same words as the web). Resolves to the error code, or null on success.
 */
export function useAuthAction() {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()

  const run = useCallback(
    async (
      call: () => Promise<AuthResult>,
      fallback: string
    ): Promise<{ ok: true } | { ok: false; code: string | undefined }> => {
      setPending(true)
      setError(undefined)
      try {
        const { error: failure } = await call()
        if (!failure) return { ok: true }
        setError(authErrorMessage(failure, fallback))
        return { ok: false, code: failure.code }
      } catch {
        setError(NETWORK_ERROR)
        return { ok: false, code: "NETWORK" }
      } finally {
        setPending(false)
      }
    },
    []
  )

  return { pending, error, setError, run }
}
