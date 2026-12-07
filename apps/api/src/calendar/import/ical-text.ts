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
  reg: "®",
  deg: "°",
  middot: "·",
  bull: "•",
  euro: "€",
  rsquo: "’",
  lsquo: "‘",
  ldquo: "“",
  rdquo: "”",
  sbquo: "‚",
  bdquo: "„",
  ordm: "º",
  ordf: "ª",
  sect: "§",
  times: "×",
  divide: "÷",
  szlig: "ß",
  ntilde: "ñ",
  Ntilde: "Ñ",
}

// Accented Latin letters: &aacute; &Eacute; &ccedil; &atilde; &ocirc; …
const ACCENTS: Record<string, string> = {
  acute: "\u0301",
  grave: "\u0300",
  circ: "\u0302",
  tilde: "\u0303",
  uml: "\u0308",
}
for (const base of "aeiouAEIOU") {
  for (const [name, mark] of Object.entries(ACCENTS)) {
    if (name === "tilde" && !"aoAO".includes(base)) continue
    const composed = (base + mark).normalize("NFC")
    if (composed.length === 1) NAMED_ENTITIES[base + name] = composed
  }
}
NAMED_ENTITIES.ccedil = "ç"
NAMED_ENTITIES.Ccedil = "Ç"
NAMED_ENTITIES.aring = "å"
NAMED_ENTITIES.Aring = "Å"
NAMED_ENTITIES.aelig = "æ"
NAMED_ENTITIES.AElig = "Æ"
NAMED_ENTITIES.oslash = "ø"
NAMED_ENTITIES.Oslash = "Ø"

function decodeEntities(text: string) {
  return text.replace(
    /&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([a-zA-Z][a-zA-Z0-9]{1,7}));/g,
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

// Only these names count as HTML: "<Maria Silva>" or "<joao@x.com>" is text.
// Every pattern excludes "<" and ">" from the tag body, so scans stay linear.
const TAG_NAMES =
  "a|abbr|b|big|blockquote|body|br|caption|center|code|dd|del|div|dl|dt|em|font|h[1-6]|head|hr|html|i|img|ins|li|ol|p|pre|s|small|span|strike|strong|sub|sup|table|tbody|td|tfoot|th|thead|tr|u|ul"
const TAG_BODY = String.raw`(?=[\s/>])[^<>]*>`
const HTML_TAG = new RegExp(String.raw`<\/?(?:${TAG_NAMES})${TAG_BODY}`, "i")
const ANY_TAG = new RegExp(String.raw`<\/?(?:${TAG_NAMES})${TAG_BODY}`, "gi")
const ANCHOR_OPEN = /<a\s[^<>]*>/gi
const ANCHOR_CLOSE = /<\/a\s*>/gi
const HREF = /href\s*=\s*(?:"([^"]*)"|'([^']*)')/i

function stripTags(text: string) {
  return text.replace(ANY_TAG, "")
}

/**
 * Replaces <a href> … </a> with "label (href)". Linear: closing tags are
 * located once and consumed left to right, never rescanned per opening tag.
 */
function convertAnchors(text: string) {
  const closings = [...text.matchAll(ANCHOR_CLOSE)].map((match) => ({
    start: match.index,
    end: match.index + match[0].length,
  }))
  if (closings.length === 0) return text

  let out = ""
  let position = 0
  let next = 0
  ANCHOR_OPEN.lastIndex = 0
  for (
    let open = ANCHOR_OPEN.exec(text);
    open !== null;
    open = ANCHOR_OPEN.exec(text)
  ) {
    const openEnd = open.index + open[0].length
    while (next < closings.length && closings[next].start < openEnd) next++
    const close = closings[next]
    if (!close) break
    const hrefMatch = HREF.exec(open[0])
    if (!hrefMatch) continue
    const href = decodeEntities(hrefMatch[1] ?? hrefMatch[2] ?? "").trim()
    const label = decodeEntities(
      stripTags(text.slice(openEnd, close.start))
    ).trim()
    out += text.slice(position, open.index)
    out +=
      href === ""
        ? label
        : label === "" || label === href
          ? href
          : `${label} (${href})`
    position = close.end
    next++
    ANCHOR_OPEN.lastIndex = close.end
  }
  return out + text.slice(position)
}

/** Collapses what HTML conversion and CRLF files leave behind. */
function tidy(text: string) {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t\u00a0]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

/** Google's HTML subset (br, p, a, b, ul/li…) as plain text; plain text passes through. */
export function htmlToText(input: string): string {
  const text = input.replace(/\r\n?/g, "\n")
  if (!HTML_TAG.test(text)) return tidy(text)

  const converted = convertAnchors(
    // Source newlines inside HTML carry no meaning.
    text.replace(/\n/g, " ")
  )
    .replace(/<br(?=[\s/>])[^<>]*>/gi, "\n")
    .replace(/<li(?=[\s/>])[^<>]*>/gi, "\n- ")
    .replace(/<\/li\s*>/gi, "")
    .replace(/<\/(?:p|div|ul|ol|h[1-6]|tr|table|blockquote)\s*>/gi, "\n")
    .replace(/<(?:p|div|h[1-6]|tr|blockquote)(?=[\s/>])[^<>]*>/gi, "\n")
  return tidy(decodeEntities(stripTags(converted)))
}

const BOILERPLATE_RULE = /^\s*-::~[:~]*::-\s*$/
const MEET_URL =
  /https?:\/\/meet\.google\.com\/[A-Za-z0-9_-]+(?:\?[^\s<>"')]*)?/

/**
 * Removes Google's "-::~:~::~ … ::~:~::-" video-conference block (from its
 * first rule line through the closing one) and returns the Meet URL it held.
 * A rule line without its partner is left alone so the rest of the text
 * survives; the Meet link is then taken from anywhere in the text.
 */
export function stripConferenceBlock(text: string): {
  text: string
  meetLink: string | null
} {
  const lines = text.split("\n")
  const rules: number[] = []
  for (let index = 0; index < lines.length; index++) {
    if (BOILERPLATE_RULE.test(lines[index])) rules.push(index)
  }
  const kept: string[] = []
  let meetLink: string | null = null
  let rule = 0
  let index = 0
  while (index < lines.length) {
    if (rule + 1 < rules.length && index === rules[rule]) {
      const close = rules[rule + 1]
      for (let inner = index + 1; inner < close; inner++) {
        meetLink ??= MEET_URL.exec(lines[inner])?.[0] ?? null
      }
      rule += 2
      index = close + 1
      continue
    }
    kept.push(lines[index])
    index++
  }
  const result = tidy(kept.join("\n"))
  return {
    text: result,
    meetLink: meetLink ?? MEET_URL.exec(text)?.[0] ?? null,
  }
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
