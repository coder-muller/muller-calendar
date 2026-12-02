const JOINED = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "short",
  year: "numeric",
})

const FULL = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "long",
  timeStyle: "short",
})

const RELATIVE = new Intl.RelativeTimeFormat("pt-BR", { numeric: "auto" })

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

export function formatJoined(iso: string): string {
  return JOINED.format(new Date(iso)).replaceAll(" de ", " ")
}

export function formatFull(iso: string): string {
  return FULL.format(new Date(iso))
}

/** "em 6 dias", "amanhã", "em 3 horas"; "expirado" once it has passed. */
export function formatExpiry(iso: string, now = Date.now()): string {
  const left = new Date(iso).getTime() - now
  if (left <= 0) return "expirado"
  if (left < HOUR) {
    return RELATIVE.format(Math.max(1, Math.round(left / MINUTE)), "minute")
  }
  // Rounded, so a fresh 7-day invite reads "7 dias", not "6".
  if (left < DAY) return RELATIVE.format(Math.round(left / HOUR), "hour")
  return RELATIVE.format(Math.round(left / DAY), "day")
}

/** Case and accent insensitive, so "joao" finds "João". */
export function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim()
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name
}
