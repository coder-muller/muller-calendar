import { createFileRoute } from "@tanstack/react-router"

import { CalendarPage } from "@/components/calendar/calendar-page"
import {
  isMonthGridView,
  isMonthViewLoaded,
  loadMonthView,
} from "@/components/calendar/views/lazy-month"
import { parseCalendarSearch } from "@/lib/calendar/search"

export const Route = createFileRoute("/_authed/_shell/calendar")({
  // Anything invalid is dropped silently (see `parseCalendarSearch`). The hook
  // validates again because parent routes merge their raw search into ours.
  validateSearch: (search: Record<string, unknown>) =>
    parseCalendarSearch(search),
  // The month grid is its own chunk. A navigation to it is held here until the
  // code is in memory: the router keeps the current screen (no pending UI is
  // set anywhere) and the switch then happens exactly as with bundled code,
  // with its keyed remount and crossfade. Nothing shows while it waits and it
  // is already loaded in practice (see `preloadMonthView`). A failed load is
  // left to the view itself (it shows nothing and retries), never an error page.
  // `beforeLoad` and not a loader: it needs no deps, so no new match (and no
  // remount of the page) when the view changes.
  // Synchronous unless there is something to wait for, so the other views'
  // navigations keep their timing.
  beforeLoad: ({ search }) => {
    if (!isMonthGridView(search.view ?? "") || isMonthViewLoaded())
      return undefined
    return loadMonthView().catch(() => undefined)
  },
  component: CalendarPage,
})
