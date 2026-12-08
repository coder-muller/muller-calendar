import { useQuery } from "@tanstack/react-query"
import {
  startAuthentication,
  type AuthenticationResponseJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from "@simplewebauthn/browser"

import { api, unwrap, unwrapAuth } from "@/lib/api"
import { authClient } from "@/lib/auth/client"
import { queryKeys } from "@/lib/query-keys"
import type { ConfirmationAction } from "@/lib/spaces/types"

export {
  hasPlatformAuthenticator,
  passkeyErrorKind,
  supportsConditionalPasskeys,
  supportsPasskeys,
  type PasskeyErrorKind,
} from "@/lib/auth/passkey-support"

/** My passkeys, newest data from the server. */
export function usePasskeys() {
  return useQuery({
    queryKey: queryKeys.passkeys,
    queryFn: () => unwrapAuth(authClient.passkey.listUserPasskeys()),
  })
}

/** A challenge fetched ahead of the tap, with the time it was issued. */
export type PasskeyChallenge = {
  options: PublicKeyCredentialRequestOptionsJSON
  fetchedAt: number
}

/** The server forgets a challenge after 5 minutes; refetch a bit before. */
const CHALLENGE_STALE_MS = 4 * 60 * 1000

export function isPasskeyChallengeStale(
  challenge: PasskeyChallenge,
  now = Date.now()
): boolean {
  return now - challenge.fetchedAt >= CHALLENGE_STALE_MS
}

/** Step one of a confirmation: ask the server for a challenge (prefetch it). */
export async function fetchPasskeyChallenge(
  action: ConfirmationAction
): Promise<PasskeyChallenge> {
  const { options } = await unwrap(
    api.api.account["passkey-challenge"].$post({ json: { action } })
  )

  return { options, fetchedAt: Date.now() }
}

/**
 * Step two, called straight from the tap: the browser prompt. Throws the
 * WebAuthn error as is; sort it with `passkeyErrorKind`.
 */
export async function promptPasskey(
  options: PublicKeyCredentialRequestOptionsJSON
): Promise<{ passkey: AuthenticationResponseJSON }> {
  const passkey = await startAuthentication({ optionsJSON: options })

  return { passkey }
}
