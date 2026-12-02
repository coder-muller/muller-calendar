import { createFileRoute } from "@tanstack/react-router"

import { SpaceSettingsPage } from "@/components/settings/space/space-settings-page"

export const Route = createFileRoute("/_authed/_shell/settings/space")({
  component: SpaceSettingsPage,
})
