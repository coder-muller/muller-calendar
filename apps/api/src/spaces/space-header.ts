import { createMiddleware } from "hono/factory"

import { ApiError } from "../http/errors"
import type { SessionEnv } from "../http/session"

export const SPACE_ID_HEADER = "x-space-id"

/**
 * The web sends the space its UI believes is active with every /api/spaces
 * request. When the session moved on (another tab switched spaces, the person
 * was removed), answering would show or change another space's data, so the
 * request is refused and the web refreshes instead.
 */
export function assertSpaceUnchanged(
  claimed: string | null | undefined,
  active: string | null | undefined
) {
  const wanted = claimed?.trim()
  if (!wanted) return
  if (wanted === (active ?? null)) return

  throw new ApiError(
    409,
    "SPACE_CHANGED",
    "The active space changed; refresh and try again"
  )
}

/** Needs `requireSession` first, and runs before the space is resolved. */
export const requireSameSpace = createMiddleware<SessionEnv>(
  async (c, next) => {
    assertSpaceUnchanged(
      c.req.header(SPACE_ID_HEADER),
      c.var.session.activeOrganizationId
    )
    await next()
  }
)
