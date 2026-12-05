import { eq } from "drizzle-orm"
import { Hono } from "hono"
import { z } from "zod"

import { getDb } from "../db"
import { organizations } from "../db/schema"
import { jsonBody } from "../http/validate"
import { publishFromRequest } from "../realtime/publish"
import { requirePermission, type SpaceEnv } from "./context"
import { EVENT_PALETTES } from "./shared"

/** Strict, so a typo'd or future field is rejected instead of ignored. */
const appearanceBody = z.strictObject({
  eventPalette: z.enum(EVENT_PALETTES),
})

/**
 * How the space looks to everyone in it. Reading goes through
 * `GET /api/spaces/current`; this only changes it.
 */
export const appearanceRoutes = new Hono<SpaceEnv>().put(
  "/",
  jsonBody(appearanceBody),
  async (c) => {
    const { organizationId } = c.var.space
    // Same bar as the space's general settings.
    requirePermission(c.var.space, { organization: ["update"] })
    const { eventPalette } = c.req.valid("json")

    await getDb()
      .update(organizations)
      .set({ eventPalette })
      .where(eq(organizations.id, organizationId))

    // Other members' clients refetch `current` to recolor their events.
    void publishFromRequest(c, organizationId, ["space"])
    return c.json({ eventPalette })
  }
)
