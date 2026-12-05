import { sql, type SQL, type SQLWrapper } from "drizzle-orm"

import { FOLD_FROM, FOLD_TO, foldForSearch } from "./shared"

/** Makes `\`, `%` and `_` literal inside a LIKE pattern. */
export function escapeLike(term: string) {
  return term.replace(/[\\%_]/g, "\\$&")
}

/** The SQL twin of `foldForSearch` (the tables travel as bound parameters). */
export function foldedSql(expression: SQLWrapper) {
  return sql`translate(lower(${expression}), ${FOLD_FROM}, ${FOLD_TO})`
}

/**
 * Every term must match at least one field (AND of ORs). Terms are bound as
 * parameters, never interpolated. Nothing to look for matches nothing.
 */
export function matchCondition(
  terms: readonly string[],
  fields: readonly SQLWrapper[]
): SQL {
  if (terms.length === 0 || fields.length === 0) return sql`false`
  const folded = fields.map((field) => foldedSql(field))
  const perTerm = terms.map((term) => {
    const pattern = `%${escapeLike(term)}%`
    return sql`(${sql.join(
      folded.map((field) => sql`${field} like ${pattern} escape '\\'`),
      sql` or `
    )})`
  })
  return sql`(${sql.join(perTerm, sql` and `)})`
}

/** Whether a text contains every term (the JS side, for generated items). */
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
 * Performance: every query is scoped by organization (indexed), and a space
 * holds thousands of events at most, so a sequential `like '%x%'` over that
 * slice is cheap; a trigram index is not needed at this scale.
 */
