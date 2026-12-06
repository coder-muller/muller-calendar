/**
 * Text helpers for the .ics import: Google writes DESCRIPTION as HTML
 * sometimes and as plain text other times, and adds a video-conference block
 * to events that have a Meet call.
 */

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  laquo: "«",
  raquo: "»",
  copy: "©",
}

function decodeEntities(text: string) {
  return text.replace(
    /&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([a-zA-Z]{2,8}));/g,
    (whole, dec?: string, hex?: string, name?: string) => {
      if (name !== undefined) return NAMED_ENTITIES[name] ?? whole
      const code =
        dec !== undefined ? Number(dec) : Number.parseInt(hex ?? "", 16)
      if (!Number.isFinite(code) || code < 1 || code > 0x10ffff) return whole
      try {
        return String.fromCodePoint(code)
      } catch {
        return whole
      }
    }
  )
}

const HTML_TAG = /<\/?[a-zA-Z][a-zA-Z0-9]*(?:\s[^>]*)?\/?>/
const ANCHOR =
  /<a\s[^>]*?href\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>([\s\S]*?)<\/a\s*>/gi

/** Collapses what HTML conversion and CRLF files leave behind. */
function tidy(text: string) {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t ]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

/** Google's HTML subset (br, p, a, b, ul/li…) as plain text; plain text passes through. */
export function htmlToText(input: string): string {
  const text = input.replace(/\r\n?/g, "\n")
  if (!HTML_TAG.test(text)) return tidy(text)

  const converted = text
    // Source newlines inside HTML carry no meaning.
    .replace(/\n/g, " ")
    .replace(
      ANCHOR,
      (
        _whole,
        doubleQuoted?: string,
        singleQuoted?: string,
        inner: string = ""
      ) => {
        const href = decodeEntities(doubleQuoted ?? singleQuoted ?? "").trim()
        const label = decodeEntities(inner.replace(/<[^>]*>/g, "")).trim()
        if (href === "") return label
        if (label === "" || label === href) return href
        return `${label} (${href})`
      }
    )
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<li(?:\s[^>]*)?>/gi, "\n- ")
    .replace(/<\/li\s*>/gi, "")
    .replace(/<\/(?:p|div|ul|ol|h[1-6]|tr|table|blockquote)\s*>/gi, "\n")
    .replace(/<(?:p|div|h[1-6]|tr|blockquote)(?:\s[^>]*)?>/gi, "\n")
    .replace(/<[^>]*>/g, "")
  return tidy(decodeEntities(converted))
}

const BOILERPLATE_RULE = /^\s*-::~[:~]*::-\s*$/
const MEET_URL =
  /https?:\/\/meet\.google\.com\/[A-Za-z0-9_-]+(?:\?[^\s<>"')]*)?/

/**
 * Removes Google's "-::~:~::~ … ::~:~::-" video-conference block (from its
 * first rule line through the closing one) and returns the Meet URL it held.
 */
export function stripConferenceBlock(text: string): {
  text: string
  meetLink: string | null
} {
  const kept: string[] = []
  let meetLink: string | null = null
  let inside = false
  for (const line of text.split("\n")) {
    if (BOILERPLATE_RULE.test(line)) {
      inside = !inside
      continue
    }
    if (inside) {
      meetLink ??= MEET_URL.exec(line)?.[0] ?? null
      continue
    }
    kept.push(line)
  }
  return { text: tidy(kept.join("\n")), meetLink }
}

const VIDEO_HOSTS = [
  "zoom.us",
  "teams.microsoft.com",
  "meet.google.com",
  "whereby.com",
  "webex.com",
]

function isVideoHost(hostname: string) {
  const host = hostname.toLowerCase()
  return VIDEO_HOSTS.some(
    (video) => host === video || host.endsWith(`.${video}`)
  )
}

/** http(s) URLs in the text that point at a video-call service, in order. */
export function findVideoLinks(text: string): string[] {
  const found: string[] = []
  for (const match of text.matchAll(/https?:\/\/[^\s<>"]+/g)) {
    const url = match[0].replace(/[.,;:!?)\]}'"]+$/, "")
    try {
      if (isVideoHost(new URL(url).hostname)) found.push(url)
    } catch {
      // not a URL: stays in the text, is not a link
    }
  }
  return found
}

/** Cuts to `max` UTF-16 units, ending with "…" (never inside a surrogate pair). */
export function truncateWithEllipsis(text: string, max: number) {
  if (text.length <= max) return { text, truncated: false }
  let cut = text.slice(0, max - 1)
  const last = cut.charCodeAt(cut.length - 1)
  if (last >= 0xd800 && last <= 0xdbff) cut = cut.slice(0, -1)
  return { text: `${cut.trimEnd()}…`, truncated: true }
}

/** iCalendar TEXT escapes, for the properties ical.js leaves raw (X-*). */
export function unescapeText(value: string) {
  return value.replace(/\\([nN,;\\])/g, (_whole, char: string) =>
    char === "n" || char === "N" ? "\n" : char
  )
}
