import { lazyComponent } from "@/lib/lazy-component"

/**
 * The month grid (and the custom run of weeks) is its own chunk: a calendar
 * that opens on the day or week view never needs it before a click. It is
 * fetched at app start when the URL asks for it (`warmPrefetch`), on idle
 * after the first screen, and on intent (the view switch's hover, focus or
 * press, the `M` key, the palette): see `preloadMonthView`.
 */
const month = lazyComponent(() =>
  import("@/components/calendar/views/month/month-view").then(
    (module) => module.MonthView
  )
)

export const LazyMonthView = month.Component
export const preloadMonthView = month.preload

/** Whether a view is drawn by the month grid. */
export function isMonthGridView(view: string) {
  return view === "month" || view === "weeks"
}
