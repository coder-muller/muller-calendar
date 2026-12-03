import { EVENT_LINK_MAX } from "api/calendar-shared"

export type LinkResult =
  | { ok: true; url: string }
  | { ok: false; error: string }

const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:/i

/**
 * What the person typed or pasted, as a link the API will accept. A bare
 * address ("meet.google.com/abc") gets https; any other scheme is refused
 * (links become clickable hrefs for everyone in the space).
 */
export function parseLink(
  raw: string,
  existing: readonly string[]
): LinkResult {
  const text = raw.trim()
  if (text === "") {
    return { ok: false, error: "Cole o endereço do link." }
  }

  const candidate = HAS_SCHEME.test(text) ? text : `https://${text}`
  const invalid = {
    ok: false,
    error: "Digite um endereço válido, como https://meet.google.com/abc.",
  } as const

  if (candidate.length > EVENT_LINK_MAX) {
    return { ok: false, error: "Este link é longo demais." }
  }

  let url: URL
  try {
    url = new URL(candidate)
  } catch {
    return invalid
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return invalid
  // "https://reuniao" is a typo, not a destination.
  if (!url.hostname.includes(".") && url.hostname !== "localhost") {
    return invalid
  }

  if (existing.includes(candidate)) {
    return { ok: false, error: "Este link já foi adicionado." }
  }
  return { ok: true, url: candidate }
}
