/**
 * A small, local read of a session's user agent (the web's `user-agent.ts`,
 * plus this app): browser and system, nothing more.
 */

// Order matters: Edge, Opera and Chrome on iOS all also say "Chrome"/"Safari".
const BROWSERS: [RegExp, string][] = [
  [/\bEdg(?:e|A|iOS)?\//, "Edge"],
  [/\bOPR\/|\bOpera\b/, "Opera"],
  [/\bSamsungBrowser\//, "Samsung Internet"],
  [/\bFirefox\/|\bFxiOS\//, "Firefox"],
  [/\bCriOS\/|\bChrome\//, "Chrome"],
  [/\bSafari\//, "Safari"],
]

// iPhone/iPad before macOS: iPadOS can say "like Mac OS X".
const SYSTEMS: [RegExp, string][] = [
  [/iPhone|iPod/, "iOS"],
  [/iPad/, "iPadOS"],
  [/Android/, "Android"],
  [/Windows/, "Windows"],
  [/CrOS/, "ChromeOS"],
  [/Mac OS X|Macintosh/, "macOS"],
  [/Linux|X11/, "Linux"],
]

const UNKNOWN = "Dispositivo desconhecido"

export type DeviceInfo = { label: string; kind: "mobile" | "desktop" }

export function describeDevice(
  userAgent: string | null | undefined
): DeviceInfo {
  const agent = userAgent?.trim()
  if (!agent) return { label: UNKNOWN, kind: "desktop" }
  // React Native's own requests: "<app>/<build> CFNetwork/… Darwin/…".
  if (/\bCFNetwork\//.test(agent) && !/\bSafari\//.test(agent)) {
    return { label: "App para iPhone", kind: "mobile" }
  }

  const browser = BROWSERS.find(([pattern]) => pattern.test(agent))?.[1]
  const system = SYSTEMS.find(([pattern]) => pattern.test(agent))?.[1]
  const kind = /iPhone|iPod|iPad|Android|Mobile/.test(agent)
    ? "mobile"
    : "desktop"

  if (browser && system) return { label: `${browser} no ${system}`, kind }
  if (browser) return { label: browser, kind }
  if (system) return { label: system, kind }
  return { label: UNKNOWN, kind }
}

const DATE_TIME = new Intl.DateTimeFormat("pt-BR", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
})

export function formatDateTime(value: Date | string | number): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? "-" : DATE_TIME.format(date)
}
