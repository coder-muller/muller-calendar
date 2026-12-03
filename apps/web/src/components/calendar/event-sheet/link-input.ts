import { EVENT_LINK_MAX } from "api/calendar-shared"

export type LinkResult =
  | { ok: true; url: string }
  | { ok: false; error: string }

/** `scheme://` is a scheme; `host:port` ("localhost:3000") is not. */
const URL_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i
/** Schemes without `//`, kept as typed so they are refused, not prefixed. */
const OPAQUE_SCHEME =
  /^(javascript|data|vbscript|file|blob|mailto|tel|sms|about|intent):/i

function hasScheme(text: string) {
  return URL_SCHEME.test(text) || OPAQUE_SCHEME.test(text)
}

/**
 * What the person typed or pasted, as a link the API will accept. A bare
 * address ("meet.google.com/abc") gets https; any other scheme (`javascript:`, `data:`, ...) is refused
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

  const candidate = hasScheme(text) ? text : `https://${text}`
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
