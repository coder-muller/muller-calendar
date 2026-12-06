type LinkKind = "meet" | "zoom" | "teams" | "webex" | "link"

export type LinkDescription = {
  kind: LinkKind
  label: string
  host: string
}

const VIDEO_KINDS: ReadonlySet<LinkKind> = new Set([
  "meet",
  "zoom",
  "teams",
  "webex",
])

/** True for the host itself or any subdomain of it, never a substring. */
function isHostOrSubdomain(host: string, domain: string) {
  return host === domain || host.endsWith(`.${domain}`)
}

/** Whether `url` is an absolute http(s) URL: the only kind ever opened. */
export function isHttpUrl(url: string): boolean {
  try {
    const { protocol } = new URL(url.trim())
    return protocol === "http:" || protocol === "https:"
  } catch {
    return false
  }
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "")
  } catch {
    return ""
  }
}

/** What a link points at, judged by its parsed host only. */
export function describeLink(url: string): LinkDescription {
  // Never a meeting (nor anything worth opening) unless it is http(s).
  if (!isHttpUrl(url)) return { kind: "link", label: url, host: "" }
  const host = hostOf(url)

  if (host === "meet.google.com") {
    return { kind: "meet", label: "Google Meet", host }
  }
  if (isHostOrSubdomain(host, "zoom.us")) {
    return { kind: "zoom", label: "Zoom", host }
  }
  if (host === "teams.microsoft.com" || host === "teams.live.com") {
    return { kind: "teams", label: "Microsoft Teams", host }
  }
  if (isHostOrSubdomain(host, "webex.com")) {
    return { kind: "webex", label: "Webex", host }
  }
  return { kind: "link", label: host || url, host }
}

/** The first video-call link, to offer a "join" action. */
export function primaryMeetingLink(links: readonly string[]) {
  return links.find((link) => VIDEO_KINDS.has(describeLink(link).kind))
}

/** Digits split like the apps show them: "812 3456 7890", "123 456 789". */
function groupDigits(digits: string): string {
  if (digits.length === 9)
    return digits.replace(/(\d{3})(\d{3})(\d{3})/, "$1 $2 $3")
  if (digits.length === 10)
    return digits.replace(/(\d{3})(\d{3})(\d{4})/, "$1 $2 $3")
  if (digits.length === 11)
    return digits.replace(/(\d{3})(\d{4})(\d{4})/, "$1 $2 $3")
  return digits.replace(/(\d{3})(?=\d)/g, "$1 ")
}

/** The meeting's own code in a link, when one can be read from it. */
function meetingCodeOf(url: URL, kind: LinkKind): string | null {
  const segments = url.pathname.split("/").filter(Boolean)
  const after = (marker: string) => {
    const index = segments.indexOf(marker)
    return index >= 0 ? (segments[index + 1] ?? null) : null
  }

  // eproc (TJRS and others): the case the hearing belongs to.
  const caseNumber = url.searchParams.get("numProcesso")?.trim()
  if (caseNumber && /^[\d.\-/]+$/.test(caseNumber)) return `Proc. ${caseNumber}`

  if (kind === "meet") {
    const code = segments[0]
    return code && /^[a-z]{3,4}-[a-z]{4}-[a-z]{3,4}$/i.test(code)
      ? code.toLowerCase()
      : null
  }
  if (kind === "zoom") {
    const id = after("j") ?? after("w") ?? after("s") ?? after("join")
    return id && /^\d{9,12}$/.test(id) ? groupDigits(id) : null
  }
  if (kind === "teams") {
    const id = after("meet")
    return id && /^\d{9,16}$/.test(id) ? groupDigits(id) : null
  }
  if (kind === "webex") {
    const id = after("meet") ?? after("join")
    if (id && /^\d{9,12}$/.test(id)) return groupDigits(id)
    return id && /^[\w.-]{1,64}$/.test(id) ? id : null
  }
  return null
}

/**
 * A long link said short for print: the host and the meeting's code
 * ("eproc1g.tjrs.jus.br · Proc. 5001019…", "zoom.us · 812 3456 7890"), or
 * the whole URL when no code can be read. The link itself stays whole.
 */
export function shortLinkText(url: string): string {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return url
  }
  const { kind, host } = describeLink(url)
  const code = meetingCodeOf(parsed, kind)
  return code && host ? `${host} · ${code}` : url
}
