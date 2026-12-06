import { createFileRoute } from "@tanstack/react-router"

import { ImportPage } from "@/components/settings/import/import-page"

export const Route = createFileRoute("/_authed/_shell/settings/import")({
  component: ImportPage,
})
