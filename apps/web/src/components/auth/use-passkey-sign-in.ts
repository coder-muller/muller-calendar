import { useCallback, useEffect, useRef, useState } from "react"

import { useFinishSignInOrReload } from "@/components/auth/use-finish-sign-in"
import { authClient } from "@/lib/auth/lazy-client"
import {
  passkeyErrorKind,
  supportsConditionalPasskeys,
  supportsPasskeys,
} from "@/lib/auth/passkey-support"
import {
  cancelPasskeyCeremony,
  loadPasskeyRuntime,
} from "@/lib/auth/passkey-runtime"

export const PASSKEY_SIGN_IN_ERROR =
  "Não foi possível entrar com o passkey. Tente de novo ou use a senha."

/**
 * True while the button's (modal) ceremony runs, from the click on. The
 * autofill waits on the runtime too, so without this it could start after the
 * click and take the modal ceremony's place.
 */
let modalCeremony = false

export type PasskeyOutcome = "signed-in" | "cancelled" | "failed"

/**
 * The explicit sign-in (a button): opens the browser prompt, finishes like
 * every other method on success. Cancelling is `"cancelled"`, never an error.
 * Leaving the step ends a prompt that is still open.
 */
export function usePasskeySignIn() {
  const finish = useFinishSignInOrReload()
  const [pending, setPending] = useState(false)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      cancelPasskeyCeremony()
    }
  }, [])

  const signIn = useCallback(async (): Promise<PasskeyOutcome> => {
    modalCeremony = true
    setPending(true)
    let outcome: PasskeyOutcome = "failed"

    try {
      // The runtime is what can hold an autofill ceremony: it must be here
      // before there is anything to cancel.
      await loadPasskeyRuntime()
      // A pending autofill ceremony must not also finish while this one runs.
      cancelPasskeyCeremony()
      const { error } = await authClient.signIn.passkey()
      outcome = error
        ? passkeyErrorKind(error) === "cancelled"
          ? "cancelled"
          : "failed"
        : "signed-in"
    } catch (error) {
      outcome = passkeyErrorKind(error) === "cancelled" ? "cancelled" : "failed"
    }

    modalCeremony = false

    // Outside the try: a failed navigation is not a failed sign-in. The
    // spinner stays until the destination has loaded.
    if (outcome === "signed-in") {
      await finish()
      return outcome
    }

    if (mounted.current) setPending(false)
    return outcome
  }, [finish])

  return { pending, signIn }
}

/**
 * Passkeys in the browser's autofill list of the email field (conditional
 * UI). Waits quietly for a pick; any other ceremony replaces it, so the
 * caller asks for `rearm()` once that one is over.
 */
export function usePasskeyAutofill() {
  const finish = useFinishSignInOrReload()
  const [round, setRound] = useState(0)

  useEffect(() => {
    if (!supportsPasskeys()) return undefined
    let active = true
    // The page paints without the WebAuthn runtime: it starts loading now,
    // beside the support check, and the wait for a pick begins as it lands.
    const runtime = loadPasskeyRuntime()
    // Awaited inside `arm`; this keeps a failed load from going unhandled.
    runtime.catch(() => undefined)

    async function arm() {
      if (!(await supportsConditionalPasskeys()) || !active) return

      try {
        await runtime
        // The button's ceremony has begun meanwhile: it owns the prompt, and
        // `rearm()` brings this wait back once it is over.
        if (!active || modalCeremony) return
        const { error } = await authClient.signIn.passkey({ autoFill: true })
        if (!active || error) return
      } catch {
        return
      }

      await finish()
    }

    void arm()

    return () => {
      active = false
      cancelPasskeyCeremony()
    }
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- `round` restarts the wait after another ceremony took its place
  }, [finish, round])

  return useCallback(() => setRound((n) => n + 1), [])
}
