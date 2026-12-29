// Hermes has no Intl.RelativeTimeFormat: the relative phrases are written by
// hand. Intl.DateTimeFormat is supported.
const SINCE = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  year: "numeric",
})

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** "expira em 6 dias", "expira amanhã", "expira em 3 horas"; "Expirado" once it has passed. */
export function formatExpiry(iso: string, now = Date.now()): string {
  const left = new Date(iso).getTime() - now
  if (left <= 0) return "Expirado"
  if (left < HOUR) {
    const minutes = Math.max(1, Math.round(left / MINUTE))
    return `expira em ${minutes} min`
  }
  // Rounded, so a fresh 7-day invite reads "7 dias", not "6".
  if (left < DAY) {
    const hours = Math.round(left / HOUR)
    return hours === 1 ? "expira em 1 hora" : `expira em ${hours} horas`
  }
  const days = Math.round(left / DAY)
  return days === 1 ? "expira amanhã" : `expira em ${days} dias`
}

/** "dezembro de 2026". */
export function formatSince(iso: string): string {
  return SINCE.format(new Date(iso))
}
