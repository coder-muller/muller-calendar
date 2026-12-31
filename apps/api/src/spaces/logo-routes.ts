import { eq } from "drizzle-orm"
import { Hono } from "hono"
import { z } from "zod"

import { actorOf, recordAudit, spaceUpdateChanges } from "../audit/record"
import { getDb } from "../db"
import { organizations } from "../db/schema"
import { ApiError } from "../http/errors"
import { jsonBody } from "../http/validate"
import { imageKey, uploadUrlBody } from "../images/schema"
import {
  createUploadUrl,
  finalizeUpload,
  replaceValue,
  type ImageStore,
} from "../images/service"
import { publishFromRequest } from "../realtime/publish"
import { requirePermission, type SpaceEnv } from "./context"
import { SPACE_LOGO_SEED_PATTERN, spaceLogoUrl } from "./shared"

const diceBody = z.strictObject({
  source: z.literal("dice"),
  seed: z.string().regex(SPACE_LOGO_SEED_PATTERN),
})

const uploadBody = z.strictObject({
  source: z.literal("upload"),
  key: imageKey,
})

const logoBody = z.discriminatedUnion("source", [uploadBody, diceBody])

/**
 * The logo row is locked, so two changes cannot log the same "from"; the
 * audit entry holds stable paths, never signed URLs.
 */
function logoStore(
  organizationId: string,
  actor: ReturnType<typeof actorOf>
): ImageStore {
  return {
    slot: "logo",
    ownerId: organizationId,
    write: (value, settle) =>
      getDb().transaction(async (tx) => {
        const [current] = await tx
          .select({ name: organizations.name, logo: organizations.logo })
          .from(organizations)
          .where(eq(organizations.id, organizationId))
          .for("update")
        if (!current) throw new ApiError(404, "NOT_FOUND", "Space not found")

        await tx
          .update(organizations)
          .set({ logo: value })
          .where(eq(organizations.id, organizationId))
        const changes = spaceUpdateChanges(current, { logo: value })
        if (changes.length > 0) {
          await recordAudit(tx, {
            organizationId,
            actor,
            action: "space.update",
            target: { id: organizationId, label: current.name },
            details: { changes },
          })
        }
        return settle(tx, current.logo)
      }),
  }
}

/**
 * The space's logo: an upload (signed PUT, then finalize), a DiceBear
 * seed, or none (the monogram). Needs the permission to edit the space.
 */
export const logoRoutes = new Hono<SpaceEnv>()
  .post("/uploads", jsonBody(uploadUrlBody), async (c) => {
    requirePermission(c.var.space, { organization: ["update"] })
    const { contentType, size } = c.req.valid("json")
    return c.json(
      await createUploadUrl({
        userId: c.var.user.id,
        slot: "logo",
        ownerId: c.var.space.organizationId,
        contentType,
        size,
      })
    )
  })

  .put("/", jsonBody(logoBody), async (c) => {
    requirePermission(c.var.space, { organization: ["update"] })
    const { organizationId } = c.var.space
    const body = c.req.valid("json")
    const store = logoStore(organizationId, actorOf(c))

    if (body.source === "upload") {
      const { image, previousKey } = await finalizeUpload(store, body.key)
      void publishFromRequest(c, organizationId, ["space"])
      return c.json({ logo: image, previousKey })
    }

    const logo = spaceLogoUrl(body.seed)
    const { previousKey } = await replaceValue(store, logo)
    void publishFromRequest(c, organizationId, ["space"])
    return c.json({ logo, previousKey })
  })

  .delete("/", async (c) => {
    requirePermission(c.var.space, { organization: ["update"] })
    const { organizationId } = c.var.space
    const { previousKey } = await replaceValue(
      logoStore(organizationId, actorOf(c)),
      null
    )
    void publishFromRequest(c, organizationId, ["space"])
    return c.json({ logo: null, previousKey })
  })
