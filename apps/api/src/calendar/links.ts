import { EVENT_LINK_MAX, MAXIMUM_EVENT_LINKS } from "./shared"

/**
 * The link as stored, or null when it is not a plain http(s) URL. Links are
 * rendered as clickable hrefs for other members, so `javascript:`, `data:` and
 * every other scheme are refused.
 */
export function normalizeLink(raw: string): string | null {
  const value = raw.trim()
  if (value === "" || value.length > EVENT_LINK_MAX) return null
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null
  if (url.hostname === "") return null
  return value
}

export type LinksResult =
  | { ok: true; links: string[] }
  | { ok: false; reason: "INVALID_LINK" | "TOO_MANY_LINKS" }

/** Trims, validates and de-duplicates (keeping order) a list of links. */
export function sanitizeLinks(input: readonly string[]): LinksResult {
  const links: string[] = []
  for (const raw of input) {
    const link = normalizeLink(raw)
    if (link === null) return { ok: false, reason: "INVALID_LINK" }
    if (!links.includes(link)) links.push(link)
  }
  if (links.length > MAXIMUM_EVENT_LINKS) {
    return { ok: false, reason: "TOO_MANY_LINKS" }
  }
  return { ok: true, links }
}
