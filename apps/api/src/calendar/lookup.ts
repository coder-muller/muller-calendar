import { MAX_END_MS, MIN_INSTANT_MS } from "./shared"

/** Most ids one lookup answers: it is for a handful of remembered events. */
export const LOOKUP_MAX_IDS = 10

/** Longest id accepted (a series key is a uuid, `~` and 13 digits). */
export const LOOKUP_ID_MAX = 200

/** What an event id on the wire stands for. */
export type LookupTarget =
  | { kind: "event"; id: string }
  | { kind: "occurrence"; seriesId: string; originalStart: Date }
  | { kind: "holiday"; id: string; date: string }

const OCCURRENCE_ID = /^(.+)~(-?\d+)$/
const HOLIDAY_ID = /^br-(\d{4}-\d{2}-\d{2})-/

/**
 * Reads the ids of the list endpoint back: a single event is its row id, an
 * occurrence of a series is `occurrenceKey(seriesId, originalStart)` (stored
 * exception or not) and a generated holiday is `br-<date>-<slug>`. Duplicates
 * and anything that cannot be an id (empty, an instant outside the supported
 * years) are left out, so they are simply absent from the answer.
 */
export function parseLookupIds(ids: readonly string[]): LookupTarget[] {
  const targets: LookupTarget[] = []
  const seen = new Set<string>()
  for (const id of ids) {
    if (id === "" || seen.has(id)) continue
    seen.add(id)

    const holiday = HOLIDAY_ID.exec(id)
    if (holiday?.[1]) {
      const day = new Date(`${holiday[1]}T00:00:00.000Z`)
      // `2026-02-31` parses in some engines as a rolled-over day: only real dates.
      if (
        !Number.isNaN(day.getTime()) &&
        day.toISOString().startsWith(holiday[1])
      ) {
        targets.push({ kind: "holiday", id, date: holiday[1] })
      }
      continue
    }
    const occurrence = OCCURRENCE_ID.exec(id)
    if (occurrence) {
      const [, seriesId, ms] = occurrence
      const at = Number(ms)
      if (
        seriesId &&
        Number.isSafeInteger(at) &&
        at >= MIN_INSTANT_MS &&
        at <= MAX_END_MS
      ) {
        targets.push({
          kind: "occurrence",
          seriesId,
          originalStart: new Date(at),
        })
      }
      continue
    }
    targets.push({ kind: "event", id })
  }
  return targets
}
