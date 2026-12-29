import { formatTime, isSameDay } from "web/calendar/dates"

const dayAndMonth = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
})

/** What a query says about how current its data is. */
type QueryAge = {
  isError: boolean
  /** Waiting for a network that is not there. */
  isPaused: boolean
  isPlaceholderData: boolean
  data: unknown
  dataUpdatedAt: number
}

/**
 * - `fresh`: the last request worked, or the first one is still on its way.
 * - `outdated`: it failed, and what is on screen is from `since`.
 * - `missing`: it failed and this period was never loaded, so an empty day
 *   means nothing.
 */
export type Freshness =
  | { kind: "fresh" }
  | { kind: "outdated"; since: Date }
  | { kind: "missing" }

export function freshnessOf(query: QueryAge): Freshness {
  if (!query.isError && !query.isPaused) return { kind: "fresh" }
  // A placeholder is another period's data.
  if (query.data === undefined || query.isPlaceholderData) {
    return { kind: "missing" }
  }
  return { kind: "outdated", since: new Date(query.dataUpdatedAt) }
}

/** "Sem atualizar desde 11:38", with the day when it was not today. */
export function outdatedLabel(since: Date, now: Date) {
  const time = formatTime(since)
  return isSameDay(since, now)
    ? `Sem atualizar desde ${time}`
    : `Sem atualizar desde ${dayAndMonth.format(since)}, ${time}`
}
