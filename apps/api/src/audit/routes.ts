import { Hono } from "hono"
import { z } from "zod"

import { loadViewer } from "../calendar/queries"
import { getDb } from "../db"
import { queryParams } from "../http/validate"
import { requirePermission, type SpaceEnv } from "../spaces/context"
import { listAudit } from "./list"
import {
  AUDIT_DOMAINS,
  AUDIT_PAGE_MAX,
  AUDIT_RISKS,
  type AuditPage,
} from "./shared"

const listQuery = z.object({
  risk: z.enum(AUDIT_RISKS).optional(),
  domain: z.enum(AUDIT_DOMAINS).optional(),
  actorId: z.string().min(1).max(100).optional(),
  cursor: z.string().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(AUDIT_PAGE_MAX).optional(),
})

export const auditRoutes = new Hono<SpaceEnv>().get(
  "/",
  queryParams(listQuery),
  async (c) => {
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
  }
)
