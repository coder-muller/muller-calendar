import { createFileRoute, Outlet, redirect } from "@tanstack/react-router"

import { AppProviders } from "@/components/providers/app-providers"
import { safeNext } from "@/lib/auth/safe-next"
import { resolveSpaceGate } from "@/lib/spaces/gate"

const ONBOARDING_PATH = "/onboarding"

/**
 * Everything below needs a session; the session is passed down in context.
 *
 * It also gates on spaces: someone with no active space and no membership
 * can only see /onboarding, and someone who has a space is never sent there.
 * The guard re-runs after the hooks that change spaces call
 * `router.invalidate()`.
 */
export const Route = createFileRoute("/_authed")({
  beforeLoad: async ({ context, location }) => {
    const found = await context.getSession()

    if (!found) {
      throw redirect({
        to: "/sign-in",
        search: { next: safeNext(location.href) ?? undefined },
        replace: true,
      })
    }

    const { session, hasSpace } = await resolveSpaceGate(found)
    const onboarding = location.pathname.replace(/\/+$/, "") === ONBOARDING_PATH

    if (!hasSpace && !onboarding) {
      throw redirect({ to: ONBOARDING_PATH, replace: true })
    }

    // Right after creating the space the person stays to invite their team.
    const inviting =
      (location.search as Record<string, unknown>).step === "invite"

    if (hasSpace && onboarding && !inviting) {
      throw redirect({ to: "/app", replace: true })
    }

    return { session }
  },
  component: AuthedLayout,
})

/** The query cache and toaster, only for the signed-in screens. */
function AuthedLayout() {
  return (
    <AppProviders>
      <Outlet />
    </AppProviders>
  )
}
