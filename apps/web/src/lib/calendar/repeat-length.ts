import { sameRule, type RecurrenceRule } from "api/calendar-rule"
import { outlastsRepeat } from "api/calendar-shared"

import { MS_PER_DAY } from "./dates"

type Span = { start: Date; end: Date; allDay: boolean }

/** All-day lengths are whole days; a DST change must not add an hour. */
function lengthOf(span: Span) {
  const length = span.end.getTime() - span.start.getTime()
  return span.allDay ? Math.round(length / MS_PER_DAY) * MS_PER_DAY : length
}

/**
 * Whether an event repeats more often than it lasts. A series saved before
 * that was refused keeps being editable while its rule and length stay as
 * they started (`initial`); any change to either is checked again.
 */
export function outlastsItsRepeat(
  value: Span & { recurrence: RecurrenceRule | null },
  initial: (Span & { recurrence: RecurrenceRule | null }) | null
) {
  if (!value.recurrence) return false
  const length = lengthOf(value)
  const unchanged =
    initial !== null &&
    sameRule(initial.recurrence, value.recurrence) &&
    lengthOf(initial) === length
  return !unchanged && outlastsRepeat(value.recurrence, length)
}
