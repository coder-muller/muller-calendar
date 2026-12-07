import { useMemo } from "react"

import { writableCalendars } from "@/components/calendar/event-sheet/calendar-memory"
import { useCalendars } from "@/lib/calendar/queries"

/** Why "Novo evento" is off, when no calendar takes events from this person. */
export const NO_WRITABLE_CALENDAR =
  "Nenhum calendário liberado para criar eventos."

/**
 * Whether there is any calendar to create an event in. While the calendars
 * are still loading it says yes: a button that flashes disabled on every
 * visit is worse than the sheet's own spinner.
 */
export function useCanCreateEvent(): boolean {
  const { data } = useCalendars()
  return useMemo(
    () => data === undefined || writableCalendars(data).length > 0,
    [data]
  )
}
