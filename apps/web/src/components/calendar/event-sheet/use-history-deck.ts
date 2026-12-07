import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react"

/** What the sheet's content can ask of the history card dealt over it. */
export type HistoryActions = {
  /**
   * Opens the history; `trigger` is where focus returns when it is left, or
   * null when it was asked from outside the sheet (the event's context menu).
   */
  show: (trigger: HTMLElement | null) => void
}

export const HistoryContext = createContext<HistoryActions | null>(null)

export function useHistoryActions(): HistoryActions {
  const actions = useContext(HistoryContext)
  if (!actions) {
    throw new Error(
      "useHistoryActions must be used inside <EventSheetProvider>"
    )
  }
  return actions
}

/**
 * Whether the history card is dealt over the event, and the focus around it.
 * Going back (the back button, the covered card's edge, Esc) gives focus to the
 * row that opened it; `reset` is for everything else (the sheet closed or
 * shows another event), where there is nothing to return to.
 */
export function useHistoryDeck() {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLElement | null>(null)
  const returning = useRef(false)

  const show = useCallback((from: HTMLElement | null) => {
    trigger.current = from
    returning.current = false
    setOpen(true)
  }, [])

  const back = useCallback(() => {
    returning.current = true
    setOpen(false)
  }, [])

  const reset = useCallback(() => {
    trigger.current = null
    returning.current = false
    setOpen(false)
  }, [])

  // After the commit that lifts `inert` off the event: before it, the row
  // could not take focus.
  useEffect(() => {
    if (open || !returning.current) return
    returning.current = false
    if (trigger.current?.isConnected) {
      trigger.current.focus({ preventScroll: true })
    }
  }, [open])

  return { open, show, back, reset }
}
