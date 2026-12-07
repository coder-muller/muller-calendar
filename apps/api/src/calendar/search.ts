import { inArray, sql, type SQL, type SQLWrapper } from "drizzle-orm"
import type { AnyColumn } from "drizzle-orm"

import { foldForSearch } from "./shared"

/** Makes `\`, `%` and `_` literal inside a LIKE pattern. */
export function escapeLike(term: string) {
  return term.replace(/[\\%_]/g, "\\$&")
}

/** The SQL twin of `foldForSearch` (`calendar_search_fold`, from the search migration). */
function foldedSql(expression: SQLWrapper) {
  return sql`calendar_search_fold(${expression})`
}

/** The LIKE pattern that finds `term` anywhere (the default escape is `\`). */
function likePattern(term: string) {
  return `%${escapeLike(term)}%`
}

/**
 * Every term must match the event's folded document (`events.search_text`,
 * served by its trigram index) or its calendar's name, which is why the
 * caller resolves, per term, the ids of the calendars whose name holds it
 * (calendars are few, so this is one cheap query). Terms are bound as
 * parameters, never interpolated. Nothing to look for matches nothing.
 */
export function matchCondition(
  terms: readonly string[],
  document: SQLWrapper,
  calendarId: AnyColumn,
  calendarIdsByTerm: readonly (readonly string[])[]
): SQL {
  if (terms.length === 0) return sql`false`
  const perTerm = terms.map((term, index) => {
    const inDocument = sql`${document} like ${likePattern(term)}`
    const named = calendarIdsByTerm[index] ?? []
    return named.length === 0
      ? inDocument
      : sql`(${inDocument} or ${inArray(calendarId, [...named])})`
  })
  return sql`(${sql.join(perTerm, sql` and `)})`
}

/** The calendar-name side of `matchCondition`: one boolean per term. */
export function nameMatches(name: SQLWrapper, terms: readonly string[]) {
  return sql<boolean[]>`array[${sql.join(
    terms.map((term) => sql`${foldedSql(name)} like ${likePattern(term)}`),
    sql`, `
  )}]`
}

/** Whether a text contains every term (the JS side, for generated items). */
export function textMatches(terms: readonly string[], ...texts: string[]) {
  if (terms.length === 0) return false
  const folded = texts.map(foldForSearch)
  return terms.every((term) => folded.some((text) => text.includes(term)))
}

export type Ranked<T> = { start: number; id: string; item: T }

function byId(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0
}

/** Soonest first, ties by id. */
export function compareUpcoming<T>(a: Ranked<T>, b: Ranked<T>) {
  return a.start - b.start || byId(a.id, b.id)
}

/** Latest first, ties by id. */
export function comparePast<T>(a: Ranked<T>, b: Ranked<T>) {
  return b.start - a.start || byId(a.id, b.id)
}

/**
 * Upcoming (soonest first) then past (latest first), cut at `limit`.
 * Each bucket must hold its best `limit + 1` candidates, so a surplus
 * anywhere means something was cut and `hasMore` is exact.
 */
export function pageResults<T>(
  upcoming: readonly Ranked<T>[],
  past: readonly Ranked<T>[],
  limit: number
) {
  const all = [
    ...upcoming.toSorted(compareUpcoming),
    ...past.toSorted(comparePast),
  ]
  return {
    items: all.slice(0, limit).map(({ item }) => item),
    hasMore: all.length > limit,
  }
}

/*
 * Performance: `events.search_text` (the folded title, description and links,
 * stored) has a trigram GIN index, so a rare word is found without walking
 * the space's history, while a common one stops early on the ordered
 * (organization, start) index; both are the planner's pick. Words under three
 * characters have no trigram and fall back to the ordered walk.
 */
