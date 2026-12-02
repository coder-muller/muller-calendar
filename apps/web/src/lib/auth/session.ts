import type { authClient } from "@/lib/auth/client"

export type SessionData = typeof authClient.$Infer.Session

let cached: Promise<SessionData | null> | null = null

/** Signed out answers `null`; anything without a user and session counts as that. */
function isSessionData(value: unknown): value is SessionData {
  return (
    typeof value === "object" &&
    value !== null &&
    "user" in value &&
    typeof value.user === "object" &&
    value.user !== null &&
    "session" in value &&
    typeof value.session === "object" &&
    value.session !== null
  )
}

/**
 * A plain fetch, not `authClient.getSession()`: the guards run on every page,
 * home included, and the better-auth client would otherwise ship in the entry
 * chunk. The client only loads with the screens that sign in or out.
 */
async function fetchSession(): Promise<SessionData | null> {
  try {
    const response = await fetch("/api/auth/get-session", {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    })

    // Signed out is an answer worth caching; a failed request is not.
    if (!response.ok) {
      if (response.status !== 401) cached = null
      return null
    }

    const body: unknown = await response.json()
    return isSessionData(body) ? body : null
  } catch {
    cached = null
    return null
  }
}

/**
 * The current session, or null. Concurrent callers (route guards, the home
 * page) share one request, and the answer is kept until `invalidateSession`.
 */
export function getSession(): Promise<SessionData | null> {
  cached ??= fetchSession()
  return cached
}

/** Forget the answer: call after signing in, signing out or verifying. */
export function invalidateSession() {
  cached = null
}
