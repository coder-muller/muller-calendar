import type { Calendar } from "@/lib/calendar/types"

const KEY = "calendar:last-event-calendar"

/** The calendar the last event was created in, if storage allows reading it. */
function readLastCalendar(): string | null {
  try {
    return window.localStorage.getItem(KEY)
  } catch {
    return null
  }
}

export function rememberCalendar(calendarId: string) {
  try {
    window.localStorage.setItem(KEY, calendarId)
  } catch {
    // Private mode or blocked storage: the default is only a convenience.
  }
}

/**
 * The calendars an event can be put in: the holidays calendar is generated
 * and read-only, and a calendar shared with me as "Só vê" takes no events, so
 * neither is ever a target (picker, memory or default).
 */
export function writableCalendars(calendars: readonly Calendar[]): Calendar[] {
  return calendars.filter(
    (calendar) => calendar.kind !== "holidays" && calendar.access === "write"
  )
}

/**
 * Where a new event goes: the one asked for, else the last one used, else the
 * first shared calendar, else whatever writable there is. Ids that no longer exist (a
 * deleted calendar) are skipped.
 */
export function defaultCalendarId(
  all: readonly Calendar[],
  requested?: string
): string {
  const calendars = writableCalendars(all)
  const exists = (id: string | null | undefined): id is string =>
    id != null && calendars.some((calendar) => calendar.id === id)

  if (exists(requested)) return requested
  const last = readLastCalendar()
  if (exists(last)) return last
  const shared = calendars.find((calendar) => calendar.visibility === "space")
  return (shared ?? calendars[0])?.id ?? ""
}
