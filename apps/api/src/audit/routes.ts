import { Hono } from "hono"
import { z } from "zod"

import { loadViewer } from "../calendar/queries"
import { getDb } from "../db"
import { queryParams } from "../http/validate"
import { requirePermission, type SpaceEnv } from "../spaces/context"
import { ApiError } from "../http/errors"
import { getAuditSnapshot, listAudit } from "./list"
import {
  AUDIT_DOMAINS,
  AUDIT_PAGE_MAX,
  AUDIT_RISKS,
  type AuditPage,
  type AuditSnapshot,
} from "./shared"

const listQuery = z.object({
  risk: z.enum(AUDIT_RISKS).optional(),
  domain: z.enum(AUDIT_DOMAINS).optional(),
  actorId: z.string().min(1).max(100).optional(),
  cursor: z.string().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(AUDIT_PAGE_MAX).optional(),
})

export const auditRoutes = new Hono<SpaceEnv>()
  .get("/", queryParams(listQuery), async (c) => {
    const space = c.var.space
    requirePermission(space, { audit: ["read"] })

    const db = getDb()
    const viewer = await loadViewer(c, db)
    const page: AuditPage = await listAudit(
      db,
      space.organizationId,
      viewer,
      c.req.valid("query")
    )
    return c.json(page)
  })
  .get("/:entryId/snapshot", async (c) => {
    const space = c.var.space
    requirePermission(space, { audit: ["read"] })

    const entryId = c.req.param("entryId")
    // Ids are UUIDs: anything longer cannot be an entry.
    if (entryId.length > 100) {
      throw new ApiError(404, "NOT_FOUND", "Entry not found")
    }
    const db = getDb()
    const viewer = await loadViewer(c, db)
    const snapshot = await getAuditSnapshot(
      db,
      space.organizationId,
      viewer,
      entryId
    )
    if (!snapshot) throw new ApiError(404, "NOT_FOUND", "Entry not found")
    return c.json(snapshot satisfies AuditSnapshot)
  })
