import {
  getActiveSpaceId,
  getSession,
  invalidateSession,
  type SessionData,
} from "@/lib/auth/session"

/**
 * Plain `fetch`, like the session itself: the route guards run in the entry
 * chunk, which must not pull in the auth client or the query layer.
 */
async function listMySpaceIds(): Promise<string[]> {
  try {
    const response = await fetch("/api/auth/organization/list", {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    })
    if (!response.ok) return []

    const body: unknown = await response.json()
    if (!Array.isArray(body)) return []

    return body.flatMap((item: unknown) =>
      typeof item === "object" &&
      item !== null &&
      "id" in item &&
      typeof item.id === "string"
        ? [item.id]
        : []
    )
  } catch {
    return []
  }
}

async function activateSpace(spaceId: string): Promise<boolean> {
  try {
    const response = await fetch("/api/auth/organization/set-active", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ organizationId: spaceId }),
    })
    return response.ok
  } catch {
    return false
  }
}

export type SpaceGate = {
  session: SessionData
  /** False: no active space and no membership, so the user must onboard. */
  hasSpace: boolean
}

/**
 * Decides whether the signed-in user can use the app shell. A session with an
 * active space passes untouched (no request). Without one, a user who still
 * belongs to spaces (they left or lost the active one) gets the first
 * activated, so they never land on onboarding with a space waiting; a user
 * with none goes to onboarding.
 */
export async function resolveSpaceGate(
  session: SessionData
): Promise<SpaceGate> {
  if (getActiveSpaceId(session)) return { session, hasSpace: true }

  const [first] = await listMySpaceIds()
  if (!first) return { session, hasSpace: false }

  if (!(await activateSpace(first))) return { session, hasSpace: false }

  invalidateSession()
  return { session: (await getSession()) ?? session, hasSpace: true }
}
