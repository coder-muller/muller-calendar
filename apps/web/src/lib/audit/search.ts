import { AUDIT_DOMAINS, type AuditDomain } from "api/audit-shared"
import { z } from "zod"

const riskSchema = z.enum(["medium", "high"])
const domainSchema = z.enum(AUDIT_DOMAINS)
const actorSchema = z.string().trim().min(1).max(100)

/**
 * The audit screen's filters, kept in the URL so a filtered view can be
 * shared and survives a reload. Every field is optional: no field is "show
 * everything". `risk` is a minimum, and "low" would be the same as no filter,
 * so it never appears here.
 */
export type AuditSearch = {
  risk?: "medium" | "high"
  domain?: AuditDomain
  /** A user id. */
  actor?: string
}

/**
 * Turns whatever the URL held into valid filters. Anything invalid (a typo, an
 * old link, a retired domain) is dropped silently: the screen never shows an
 * error for a bad link, it just shows more.
 */
export function parseAuditSearch(raw: Record<string, unknown>): AuditSearch {
  const risk = riskSchema.safeParse(raw.risk)
  const domain = domainSchema.safeParse(raw.domain)
  // The router reads a value like "123" back as a number.
  const actor = actorSchema.safeParse(
    typeof raw.actor === "number" ? String(raw.actor) : raw.actor
  )

  return {
    ...(risk.success ? { risk: risk.data } : {}),
    ...(domain.success ? { domain: domain.data } : {}),
    ...(actor.success ? { actor: actor.data } : {}),
  }
}
