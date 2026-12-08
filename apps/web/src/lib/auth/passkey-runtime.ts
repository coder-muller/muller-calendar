import { loadAuthClient } from "@/lib/auth/lazy-client"

type AbortService =
  typeof import("@simplewebauthn/browser").WebAuthnAbortService

let abortService: AbortService | undefined
let loading: Promise<void> | undefined

/**
 * Loads what a passkey ceremony needs (the auth client and the WebAuthn
 * abort handle). The sign-in page paints without them; resolves once both
 * are here, and a failed load (offline) is retried by the next call.
 */
export function loadPasskeyRuntime(): Promise<void> {
  loading ??= Promise.all([
    loadAuthClient(),
    import("@simplewebauthn/browser"),
  ]).then(([, webauthn]) => {
    abortService = webauthn.WebAuthnAbortService
  })
  loading.catch(() => {
    loading = undefined
  })
  return loading
}

/**
 * Ends a ceremony that is waiting on the browser. Before the runtime loads no
 * ceremony can exist, so there is nothing to end.
 */
export function cancelPasskeyCeremony(): void {
  abortService?.cancelCeremony()
}
