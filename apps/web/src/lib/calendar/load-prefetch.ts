import { preloadMonthView } from "@/components/calendar/views/lazy-month"

/**
 * The calendar's early requests live in their own module (the API client and
 * the query layer come with it), which guests must not download: it is only
 * imported on the paths whose first screen is the calendar.
 */
const CALENDAR_PATH = /^\/(calendar|app)\/?$/

let loading: Promise<typeof import("@/lib/calendar/prefetch")> | null = null

/** One import for everyone who asks; a failed one is tried again next time. */
export function loadPrefetch() {
  loading ??= import("@/lib/calendar/prefetch").catch((error: unknown) => {
    loading = null
    throw error
  })
  return loading
}

/** The views the month grid draws (`weeks` is a custom run of weeks). */
const MONTH_GRID_VIEWS = new Set(["month", "weeks"])

/**
 * Called as the entry starts: fetches and evaluates the module while the
 * session request is still in flight, so the calendar's requests can leave the
 * moment the session says which space it is (no import round trip then).
 *
 * A calendar that opens on the month also needs the month's code, which is
 * its own chunk (not in the calendar's): it is asked for now, beside the
 * calendar's chunk, so a month-first load adds no round trip. The URL is read
 * the cheap way (the full parser would bring the date helpers into the entry).
 */
export function warmPrefetch(pathname: string, search = "") {
  if (!CALENDAR_PATH.test(pathname)) return
  void loadPrefetch().catch(() => {})
  const view = new URLSearchParams(search).get("view")
  if (view !== null && MONTH_GRID_VIEWS.has(view)) preloadMonthView()
}
