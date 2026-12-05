import { createFileRoute } from "@tanstack/react-router"

import { CalendarPage } from "@/components/calendar/calendar-page"
import { parseCalendarSearch } from "@/lib/calendar/search"

export const Route = createFileRoute("/_authed/_shell/calendar")({
  // Anything invalid is dropped silently (see `parseCalendarSearch`). The hook
  // validates again because parent routes merge their raw search into ours.
  validateSearch: (search: Record<string, unknown>) =>
    parseCalendarSearch(search),
  component: CalendarPage,
})
