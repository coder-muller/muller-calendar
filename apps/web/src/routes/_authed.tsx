import { createFileRoute, redirect } from "@tanstack/react-router"

import { safeNext } from "@/lib/auth/safe-next"

/** Everything below needs a session; the session is passed down in context. */
export const Route = createFileRoute("/_authed")({
  beforeLoad: async ({ context, location }) => {
    const session = await context.getSession()

    if (!session) {
      throw redirect({
        to: "/sign-in",
        search: { next: safeNext(location.href) ?? undefined },
        replace: true,
      })
    }

    return { session }
  },
})
