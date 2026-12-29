import type { RecurrenceRule } from "api/calendar-recurrence"
import { addDays, addMinutes, atMinutes, startOfDay } from "web/calendar/dates"
import { isHttpUrl } from "web/calendar/links"
import { followStart } from "web/calendar/recurrence-copy"
import type { EventInput } from "web/calendar/types"

/**
 * Pure rules of the event form, kept out of the screen so they can be
 * tested: what a new event starts as, how the times move together, and what
 * the form refuses before it ever reaches the API.
 */

const DEFAULT_MINUTES = 60
export const MAX_LINKS = 5

/** A new event: the next whole hour today, 09:00 on another day, one hour long. */
export function newEventTimes(
  day: Date,
  now: Date,
  minutes?: number
): { start: Date; end: Date } {
  const base = startOfDay(day)
  let startMinutes = minutes
  if (startMinutes === undefined) {
    const isToday = base.getTime() === startOfDay(now).getTime()
    startMinutes = isToday
      ? Math.min(23 * 60, (now.getHours() + 1) * 60)
      : 9 * 60
  }
  const start = atMinutes(base, startMinutes)
  return { start, end: addMinutes(start, DEFAULT_MINUTES) }
}

/** A new start moves the end with it (the duration stays), like iOS Calendar. */
export function moveStart(input: EventInput, start: Date): EventInput {
  const duration = input.end.getTime() - input.start.getTime()
  const recurrence = input.recurrence
    ? followStart(input.recurrence, input.start, start)
    : null
  return {
    ...input,
    start,
    end: new Date(start.getTime() + Math.max(duration, 0)),
    recurrence,
  }
}

/**
 * A new end. Before the start it would be an invalid event, so the start
 * moves back to keep the duration (an all-day end is its last day, inclusive).
 */
export function moveEnd(input: EventInput, end: Date): EventInput {
  if (input.allDay) {
    const exclusive = addDays(startOfDay(end), 1)
    if (exclusive.getTime() <= input.start.getTime()) {
      const days = Math.round(
        (input.end.getTime() - input.start.getTime()) / 86_400_000
      )
      return {
        ...input,
        start: addDays(exclusive, -Math.max(days, 1)),
        end: exclusive,
      }
    }
    return { ...input, end: exclusive }
  }
  if (end.getTime() <= input.start.getTime()) {
    const duration = input.end.getTime() - input.start.getTime()
    return { ...input, start: new Date(end.getTime() - duration), end }
  }
  return { ...input, end }
}

/** Switching all-day keeps the days and gives timed events a sensible hour. */
export function toggleAllDay(input: EventInput, allDay: boolean): EventInput {
  if (allDay === input.allDay) return input
  if (allDay) {
    const start = startOfDay(input.start)
    const lastDay = startOfDay(new Date(input.end.getTime() - 1))
    const end = addDays(lastDay < start ? start : lastDay, 1)
    return { ...input, allDay, start, end }
  }
  const start = atMinutes(input.start, 9 * 60)
  return { ...input, allDay, start, end: addMinutes(start, DEFAULT_MINUTES) }
}

export type FormErrors = Partial<Record<"title" | "time" | "links", string>>

export function validateEvent(input: EventInput): FormErrors {
  const errors: FormErrors = {}
  if (!input.title.trim()) errors.title = "Dê um título ao evento."
  if (input.end.getTime() <= input.start.getTime()) {
    errors.time = "O fim precisa ser depois do início."
  }
  const links = input.links.map((link) => link.trim()).filter(Boolean)
  if (links.length > MAX_LINKS)
    errors.links = `Adicione no máximo ${MAX_LINKS} links.`
  else if (links.some((link) => !isHttpUrl(link))) {
    errors.links = "Use links começando com http:// ou https://."
  }
  return errors
}

/** The links as saved: trimmed, empty rows dropped, no repeats. */
export function cleanLinks(links: readonly string[]): string[] {
  return [...new Set(links.map((link) => link.trim()).filter(Boolean))]
}

/**
 * Whether an edit of one occurrence changes what only a wider scope may
 * change (the API answers SCOPE_NOT_ALLOWED for "this").
 */
export function needsWideScope(
  before: { calendarId: string; recurrence: RecurrenceRule | null },
  after: { calendarId: string; recurrence: RecurrenceRule | null }
): boolean {
  return (
    before.calendarId !== after.calendarId ||
    JSON.stringify(before.recurrence) !== JSON.stringify(after.recurrence)
  )
}
