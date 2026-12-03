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

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "")
  } catch {
    return ""
  }
}

/** What a link points at, judged by its parsed host only. */
export function describeLink(url: string): LinkDescription {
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
