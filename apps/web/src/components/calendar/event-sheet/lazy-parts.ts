import { lazyComponent } from "@/lib/lazy-component"

/**
 * What the event sheet shows once it is open. They are separate chunks (the
 * form alone brings the schema and form libraries), loaded after first paint
 * and again whenever the sheet, the card or a deletion is asked for, so the
 * first open finds them in memory.
 */
const form = lazyComponent(() =>
  import("@/components/calendar/event-sheet/event-form").then(
    (module) => module.EventForm
  )
)
const details = lazyComponent(() =>
  import("@/components/calendar/event-sheet/event-details").then(
    (module) => module.EventDetails
  )
)
const history = lazyComponent(() =>
  import("@/components/calendar/event-sheet/history-card").then(
    (module) => module.HistoryCard
  )
)
const deleteConfirm = lazyComponent(() =>
  import("@/components/calendar/event-peek/delete-confirm").then(
    (module) => module.DeleteConfirm
  )
)

export const LazyEventForm = form.Component
export const LazyEventDetails = details.Component
export const LazyHistoryCard = history.Component
export const LazyDeleteConfirm = deleteConfirm.Component

export function preloadEventSheet() {
  form.preload()
  details.preload()
  history.preload()
  deleteConfirm.preload()
}

/** Ids the sheet looks up in the DOM; kept equal to the parts' own (tested). */
export const EVENT_TITLE_ID = "event-sheet-title"
export const HISTORY_TITLE_ID = "event-history-title"
