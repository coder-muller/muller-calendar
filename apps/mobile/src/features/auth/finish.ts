import { authClient } from "@/lib/auth"
import { forgetEverything } from "@/lib/query"

/**
 * After a successful sign-in or verification: drop any cache of a previous
 * account, then read the new session. The root layout's guard sees it and
 * swaps the signed-out stack for the app.
 */
export async function finishSignIn() {
  await forgetEverything()
  await authClient.getSession({ query: { disableCookieCache: true } })
}

/** Sign out here and on the server; nothing of the account stays on the device. */
export async function signOut() {
  try {
    await authClient.signOut()
  } finally {
    await forgetEverything()
  }
}
