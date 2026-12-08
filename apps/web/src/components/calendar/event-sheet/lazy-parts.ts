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

const peek = lazyComponent(() =>
  import("@/components/calendar/event-peek/event-peek").then(
    (module) => module.EventPeek
  )
)
// The question asked after a drag, a delete or a save of a recurring event.
const scope = lazyComponent(() =>
  import("@/components/calendar/event-sheet/scope-popup").then(
    (module) => module.ScopePopup
  )
)
// Phones only: the drawer brings Base UI's whole swipe machinery.
const phoneFrame = lazyComponent(() =>
  import("@/components/calendar/event-sheet/phone-frame").then(
    (module) => module.PhoneFrame
  )
)

export const LazyEventForm = form.Component
export const LazyEventDetails = details.Component
export const LazyHistoryCard = history.Component
export const LazyDeleteConfirm = deleteConfirm.Component
export const LazyEventPeek = peek.Component
export const LazyScopePopup = scope.Component
export const LazyPhoneFrame = phoneFrame.Component

export function preloadEventSheet() {
  form.preload()
  details.preload()
  history.preload()
  deleteConfirm.preload()
  preloadEventPopups()
  // Same breakpoint as `useIsMobile` (packages/ui): a desk never needs it.
  if (window.matchMedia("(max-width: 767px)").matches) phoneFrame.preload()
}

/**
 * The cards that open from an event: the peek and the scope question. Also
 * called when a pointer reaches an event, since a press may open the card or
 * start a drag that ends in the question.
 */
export function preloadEventPopups() {
  peek.preload()
  scope.preload()
}

/** Ids the sheet looks up in the DOM; kept equal to the parts' own (tested). */
export const EVENT_TITLE_ID = "event-sheet-title"
export const HISTORY_TITLE_ID = "event-history-title"
