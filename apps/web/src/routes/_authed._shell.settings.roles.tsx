import { createFileRoute } from "@tanstack/react-router"

import { RolesPage } from "@/components/settings/roles/roles-page"

export const Route = createFileRoute("/_authed/_shell/settings/roles")({
  component: RolesPage,
})
