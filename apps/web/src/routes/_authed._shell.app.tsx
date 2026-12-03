import { createFileRoute } from "@tanstack/react-router"

import { HomePage } from "@/components/shell/home-page"

export const Route = createFileRoute("/_authed/_shell/app")({
  component: HomePage,
})
