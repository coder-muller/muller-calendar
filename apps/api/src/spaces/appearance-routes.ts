import { eq } from "drizzle-orm"
import { Hono } from "hono"
import { z } from "zod"

import { actorOf, recordAudit, snapshotDelta } from "../audit/record"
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

    const changed = await getDb().transaction(async (tx) => {
      // Locked, so two saves cannot both log the same "from".
      const [current] = await tx
        .select({
          name: organizations.name,
          eventPalette: organizations.eventPalette,
        })
        .from(organizations)
        .where(eq(organizations.id, organizationId))
        .for("update")
      if (!current || current.eventPalette === eventPalette) return false

      await tx
        .update(organizations)
        .set({ eventPalette })
        .where(eq(organizations.id, organizationId))
      await recordAudit(tx, {
        organizationId,
        actor: actorOf(c),
        action: "space.update",
        target: { id: organizationId, label: current.name },
        details: {
          changes: [
            { field: "palette", from: current.eventPalette, to: eventPalette },
          ],
        },
        snapshot: snapshotDelta(
          { eventPalette: current.eventPalette },
          { eventPalette }
        ),
      })
      return true
    })

    // Other members' clients refetch `current` to recolor their events.
    if (changed) void publishFromRequest(c, organizationId, ["space"])
    return c.json({ eventPalette })
  }
)
