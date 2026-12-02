import { createFileRoute } from "@tanstack/react-router"

import { AccountPage } from "@/components/account/account-page"

export const Route = createFileRoute("/_authed/_shell/account")({
  component: AccountPage,
})
