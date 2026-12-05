/**
 * Shared text cleanup for the three renderers. Event text is typed (or pasted)
 * by people, so any of it can carry characters a file format cannot store.
 */

// Characters XML 1.0 forbids (Word and Excel are XML): C0 controls except
// tab, line feed and carriage return, plus U+FFFE and U+FFFF. The C1 range is
// legal XML but never meant to be printed, so it goes too.
// oxlint-disable-next-line no-control-regex
const ILLEGAL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F￾￿]/g

// A surrogate half with no partner would make the XML (or UTF-8) invalid.
const LONE_SURROGATE =
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g

/** Text safe to store anywhere: no illegal characters, "\n" line breaks only. */
export function sanitizeText(value: string): string {
  return value
    .replace(/\r\n?|\u2028|\u2029/g, "\n")
    .replace(ILLEGAL, "")
    .replace(LONE_SURROGATE, "")
}

/** One-line text (titles, labels): line breaks and tabs become spaces. */
export function sanitizeLine(value: string): string {
  return sanitizeText(value).replace(/\s+/g, " ").trim()
}

/** Whether a link is safe to make clickable: absolute http(s) only. */
export function safeHref(url: string): string | null {
  try {
    const parsed = new URL(url.trim())
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null
    return parsed.href
  } catch {
    return null
  }
}
