import { createFileRoute, Outlet, redirect } from "@tanstack/react-router"

import { AppProviders } from "@/components/providers/app-providers"
import { safeNext } from "@/lib/auth/safe-next"
import { getActiveSpaceId } from "@/lib/auth/session"
import { resolveSpaceGate } from "@/lib/spaces/gate"
import { useSpaceChangedRefresh } from "@/lib/spaces/refresh"
import { setBelievedSpaceId } from "@/lib/spaces/space-header"

const ONBOARDING_PATH = "/onboarding"
const CALENDAR_PATH = "/calendar"

/**
 * Everything below needs a session; the session is passed down in context.
 *
 * It also gates on spaces: someone with no active space and no membership
 * can only see /onboarding, and someone who has a space is never sent there.
 * The guard re-runs after the hooks that change spaces call
 * `router.invalidate()`.
 */
export const Route = createFileRoute("/_authed")({
  beforeLoad: async ({ context, location, preload }) => {
    const found = await context.getSession()

    if (!found) {
      throw redirect({
        to: "/sign-in",
        search: { next: safeNext(location.href) ?? undefined },
        replace: true,
      })
    }

    const { session, hasSpace } = await resolveSpaceGate(found, { preload })
    const onboarding = location.pathname.replace(/\/+$/, "") === ONBOARDING_PATH

    if (!hasSpace && !onboarding) {
      throw redirect({ to: ONBOARDING_PATH, replace: true })
    }

    // Right after creating the space the person stays to set up the calendar
    // and invite their team (`?step=calendar`, then `?step=invite`).
    const { step } = location.search as Record<string, unknown>
    const staying = step === "calendar" || step === "invite"

    if (hasSpace && onboarding && !staying) {
      throw redirect({ to: "/calendar", replace: true })
    }

    // A preload is not a visit: only a real navigation updates what the
    // `x-space-id` header says this tab is looking at.
    if (!preload) {
      const spaceId = getActiveSpaceId(session)
      setBelievedSpaceId(spaceId)

      // Start the calendar's requests now instead of when its code has
      // loaded and mounted. Dynamic import keeps the API client out of the
      // guest bundle; nothing here is awaited or can fail the navigation.
      if (
        hasSpace &&
        spaceId !== null &&
        location.pathname.replace(/\/+$/, "") === CALENDAR_PATH
      ) {
        const search = location.search as Record<string, unknown>
        void import("@/lib/calendar/prefetch")
          .then((module) => module.prefetchCalendar(spaceId, search))
          .catch(() => {})
      }
    }

    return { session }
  },
  component: AuthedLayout,
})

/** The query cache and toaster, only for the signed-in screens. */
function AuthedLayout() {
  return (
    <AppProviders>
      <SpaceChangedRefresh />
      <Outlet />
    </AppProviders>
  )
}

/** A 409 SPACE_CHANGED from any space call refreshes the spaces. */
function SpaceChangedRefresh() {
  useSpaceChangedRefresh()
  return null
}
