import { useCallback } from "react"

import { useEventSheetActions } from "@/components/calendar/event-sheet/event-sheet-provider"
import { useToday } from "@/components/calendar/use-calendar-nav"
import {
  addMinutes,
  atMinutes,
  visibleRange,
  type CalendarView,
} from "@/lib/calendar/dates"

/** A new event with no time of its own starts at 9:00 of the day on screen. */
const DEFAULT_START_MINUTES = 9 * 60

/**
 * Opens the new-event sheet. While today is on screen the sheet picks its own
 * default (the next half hour); when browsing another period, an event that
 * lands on a day you cannot see would be a surprise, so it starts at 9:00 of
 * the day you are on.
 */
export function useNewEvent(
  view: CalendarView,
  anchor: Date,
  compact: boolean
) {
  const { openCreate } = useEventSheetActions()
  const today = useToday()

  return useCallback(() => {
    const { start, end } = visibleRange(view, anchor, { compact })
    if (today >= start && today < end) {
      openCreate()
      return
    }
    const from = atMinutes(anchor, DEFAULT_START_MINUTES)
    openCreate({ start: from, end: addMinutes(from, 60), allDay: false })
  }, [openCreate, today, view, anchor, compact])
}
