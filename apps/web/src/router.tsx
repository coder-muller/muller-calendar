import { createRouter } from "@tanstack/react-router"

import { getSession } from "@/lib/auth/session"
import { markFirstScreenReady } from "@/lib/idle"
import { routeTree } from "@/routeTree.gen"

export const router = createRouter({
  routeTree,
  context: { getSession },
  // Hovering or focusing a link warms its code and its guards.
  defaultPreload: "intent",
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
