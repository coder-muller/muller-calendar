import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { SpaceSettingsPage } from "@/components/settings/space/space-settings-page"

const searchSchema = z.object({
  /** A member id: opens the ownership transfer with that member chosen. */
  transferTo: z.string().min(1).optional().catch(undefined),
})

export const Route = createFileRoute("/_authed/_shell/settings/space")({
  validateSearch: searchSchema,
  component: SpaceSettingsPage,
})
