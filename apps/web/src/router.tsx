import { createRouter } from "@tanstack/react-router"

import { getSession } from "@/lib/auth/session"
import { markFirstScreenReady } from "@/lib/idle"
import { matchPage, NOT_FOUND_TITLE } from "@/lib/seo/pages"
import { routeTree } from "@/routeTree.gen"

export const router = createRouter({
  routeTree,
  context: { getSession },
  // Hovering or focusing a link warms its code and its guards.
  defaultPreload: "intent",
})

// The server bakes each page's title into its HTML; this keeps the tab title
// right on client-side navigation.
// A known path whose route threw notFound() (e.g. /admin for a non-admin)
// shows the not-found screen, so it gets the not-found title too.
router.subscribe("onResolved", ({ toLocation }) => {
  const notFound = router.state.matches.some(
    (match) => match.status === "notFound"
  )
  const page = notFound ? undefined : matchPage(toLocation.pathname)
  document.title = page?.title ?? NOT_FOUND_TITLE
})

// Pages that load no events (settings, onboarding, sign-in...) are ready once
// rendered; the calendar signals itself when its first events arrive.
const FIRST_RENDER_GRACE_MS = 1000
router.subscribe("onRendered", ({ toLocation }) => {
  if (toLocation.pathname.replace(/\/+$/, "") !== "/calendar") {
    window.setTimeout(markFirstScreenReady, FIRST_RENDER_GRACE_MS)
  }
})

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router
  }
}
