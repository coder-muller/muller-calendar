import { useMatch } from "@tanstack/react-router"

import { getActiveSpaceId } from "@/lib/auth/session"

/**
 * The active space id from the session in the router context, or null (no
 * space yet, or on a public page such as /invite). It changes when a space
 * is switched, created or left, because those hooks re-run the route guards.
 */
export function useActiveSpaceId(): string | null {
  const id = useMatch({
    from: "/_authed",
    shouldThrow: false,
    select: (match) => getActiveSpaceId(match.context.session),
  })

  return id ?? null
}
