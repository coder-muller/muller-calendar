/**
 * The recurrence rule type and `sameRule`, free of zod and of everything else,
 * so the web app can import them (`api/calendar-rule`) without pulling the
 * validation schema into its bundle. `recurrence.ts` re-exports both.
 */

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6 // 0 = Sunday (JS getDay)
export type RecurrenceFreq = "daily" | "weekly" | "monthly" | "yearly"
export type RecurrenceEnds =
  | { kind: "never" }
  | { kind: "until"; date: string } // "YYYY-MM-DD", inclusive, local day of the series
  | { kind: "count"; count: number } // 1..MAXIMUM_RECURRENCE_COUNT, counts from the series start
export type RecurrenceRule = {
  freq: RecurrenceFreq
  interval: number // 1..MAXIMUM_RECURRENCE_INTERVAL
  /** weekly only: non-empty, unique, sorted ascending. The start is always the first occurrence, even off these days. */
  byWeekday?: Weekday[]
  /** monthly only. "day": same day-of-month as start (months without it are skipped). "weekday": the nth (1..4, or -1 = last) weekday-of-start in the month. */
  monthly?: { kind: "day" } | { kind: "weekday"; nth: 1 | 2 | 3 | 4 | -1 }
  ends: RecurrenceEnds
}

/** Deduped and ascending. */
export function normalizeWeekdays<T extends number>(
  weekdays: readonly T[]
): T[] {
  return [...new Set(weekdays)].toSorted((a, b) => a - b)
}

/** Whether two rules (or two absences of one) describe the same recurrence. */
export function sameRule(
  a: RecurrenceRule | null,
  b: RecurrenceRule | null
): boolean {
  if (a === null || b === null) return a === b
  return canonical(a) === canonical(b)
}

/** Only what affects the occurrences, so an absent `monthly` equals "day". */
function canonical(rule: RecurrenceRule) {
  const monthly = rule.monthly
  return JSON.stringify([
    rule.freq,
    rule.interval,
    rule.freq === "weekly" && rule.byWeekday
      ? normalizeWeekdays(rule.byWeekday)
      : null,
    rule.freq === "monthly"
      ? monthly?.kind === "weekday"
        ? monthly.nth
        : 0
      : null,
    rule.ends.kind,
    rule.ends.kind === "until" ? rule.ends.date : null,
    rule.ends.kind === "count" ? rule.ends.count : null,
  ])
}
