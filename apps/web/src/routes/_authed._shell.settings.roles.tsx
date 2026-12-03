import { createFileRoute } from "@tanstack/react-router"

import { RolesPage } from "@/components/settings/roles/roles-page"
import { getActiveSpaceId } from "@/lib/auth/session"

export const Route = createFileRoute("/_authed/_shell/settings/roles")({
  // Members without permission to read roles never see the screen.
  beforeLoad: async ({ context }) => {
    const { requireRolesAccess } = await import("@/lib/spaces/guards")
    await requireRolesAccess(getActiveSpaceId(context.session))
  },
  component: RolesPage,
})
