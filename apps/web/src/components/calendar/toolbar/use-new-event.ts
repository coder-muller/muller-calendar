import { useCallback } from "react"

import {
  useCanCreateEvent,
  NO_WRITABLE_CALENDAR,
} from "@/components/calendar/event-sheet/use-can-create-event"
import { useEventSheetActions } from "@/components/calendar/event-sheet/event-sheet-provider"
import { useToday } from "@/components/calendar/use-calendar-nav"
import {
  addMinutes,
  atMinutes,
  visibleRange,
  type CalendarView,
} from "@/lib/calendar/dates"
import { toast } from "@/lib/toast"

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
  compact: boolean,
  count?: number
) {
  const { openCreate } = useEventSheetActions()
  const today = useToday()
  const canCreate = useCanCreateEvent()

  return useCallback(() => {
    if (!canCreate) {
      // Buttons only look off (so the reason stays reachable); a shortcut or
      // a phone tap lands here and is told why nothing opened.
      toast(NO_WRITABLE_CALENDAR, { id: "no-writable-calendar" })
      return
    }
    const { start, end } = visibleRange(view, anchor, { compact, count })
    if (today >= start && today < end) {
      openCreate()
      return
    }
    const from = atMinutes(anchor, DEFAULT_START_MINUTES)
    openCreate({ start: from, end: addMinutes(from, 60), allDay: false })
  }, [openCreate, canCreate, today, view, anchor, compact, count])
}
