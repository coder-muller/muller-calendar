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

/**
 * Called as the entry starts: fetches and evaluates the module while the
 * session request is still in flight, so the calendar's requests can leave the
 * moment the session says which space it is (no import round trip then).
 */
export function warmPrefetch(pathname: string) {
  if (CALENDAR_PATH.test(pathname)) void loadPrefetch().catch(() => {})
}
