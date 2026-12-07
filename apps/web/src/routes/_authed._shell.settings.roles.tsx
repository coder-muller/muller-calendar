import { createFileRoute, redirect } from "@tanstack/react-router"

/** The old roles screen: bookmarks land on the members list. */
export const Route = createFileRoute("/_authed/_shell/settings/roles")({
  beforeLoad: () => {
    throw redirect({ to: "/settings/members", replace: true })
  },
})
