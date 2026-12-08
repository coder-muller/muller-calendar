import { createFileRoute } from "@tanstack/react-router"

import { TemplatesPage } from "@/components/settings/templates/templates-page"

export const Route = createFileRoute("/_authed/_shell/settings/templates")({
  component: TemplatesPage,
})
