import { useRouter } from "@tanstack/react-router"
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react"
import { createPortal } from "react-dom"

import {
  isDragActive,
  isOverlayOpen,
  isTyping,
} from "@/components/calendar/use-calendar-shortcuts"
import { rememberRecent, toRecent } from "@/components/search/recent-events"
import { SearchPalette } from "@/components/search/search-palette"
import { useSessionUser } from "@/lib/auth/use-session-user"
import { toDateKey } from "@/lib/calendar/dates"
import { parseCalendarSearch } from "@/lib/calendar/search"
import type { CalendarEvent } from "@/lib/calendar/types"
import { useActiveSpaceId } from "@/lib/spaces/use-active-space-id"

/** A result that was opened and is waiting to be shown on the calendar. */
export type RevealRequest = {
  seq: number
  event: CalendarEvent
  /** When it was made: one that nobody picked up for a while is dropped. */
  at: number
}

type SearchControls = {
  isOpen: boolean
  open: () => void
  close: () => void
  /** The header button; focus goes back to it when the palette closes. */
  triggerRef: RefObject<HTMLButtonElement | null>
}

type RevealControls = {
  request: RevealRequest | null
  /** Done (shown or given up): forget the request, if it is still `seq`. */
  settle: (seq: number) => void
}

const ControlsContext = createContext<SearchControls | null>(null)
const RevealContext = createContext<RevealControls | null>(null)

export function useSearchPalette(): SearchControls {
  const controls = useContext(ControlsContext)
  if (!controls) {
    throw new Error("useSearchPalette must be used inside <SearchProvider>")
  }
  return controls
}

/** For the calendar page; `null` outside the signed-in shell. */
export function useRevealRequest(): RevealControls | null {
  return useContext(RevealContext)
}

/**
 * A confirmation, sheet or drawer owns focus: do not open on top of it. Base
 * UI never sets `aria-modal`, so every dialog counts, except the palette and
 * the event's quick card (a light popover that ⌘K may replace).
 */
function isForeignModalOpen() {
  return (
    document.querySelector(
      '[role="alertdialog"], [role="dialog"]:not([data-search-palette]):not([data-event-peek])'
    ) !== null
  )
}

/**
 * The global event search: owns whether the palette is open, its keys
 * (⌘K / Ctrl+K toggles; "/" opens outside a text field and with nothing else
 * open), and what happens to a result that is opened.
 */
export function SearchProvider({ children }: { children: ReactNode }) {
  const router = useRouter()
  const user = useSessionUser()
  const spaceId = useActiveSpaceId()
  const [isOpen, setIsOpen] = useState(false)
  const [request, setRequest] = useState<RevealRequest | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const restoreFocus = useRef(true)
  const wasOpen = useRef(false)
  const seq = useRef(0)

  const open = useCallback(() => {
    restoreFocus.current = true
    setIsOpen(true)
  }, [])
  const close = useCallback(() => setIsOpen(false), [])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.isComposing) return
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === "k"
      ) {
        // Browsers give Ctrl+K a job of their own (address bar, search).
        event.preventDefault()
        if (event.repeat) return
        if (isForeignModalOpen()) return
        restoreFocus.current = true
        setIsOpen((value) => !value)
        return
      }
      if (
        event.key === "/" &&
        !event.defaultPrevented &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !isTyping(event.target) &&
        !isOverlayOpen() &&
        !isDragActive()
      ) {
        event.preventDefault()
        open()
      }
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [open])

  // Closing by hand returns to the button; opening a result does not, because
  // focus is about to move to the event's quick card.
  useEffect(() => {
    if (wasOpen.current && !isOpen && restoreFocus.current) {
      triggerRef.current?.focus({ preventScroll: true })
    }
    wasOpen.current = isOpen
  }, [isOpen])

  const openResult = useCallback(
    (event: CalendarEvent) => {
      restoreFocus.current = false
      setIsOpen(false)
      if (user && spaceId) rememberRecent(user.id, spaceId, toRecent(event))

      // On the calendar the view stays; from anywhere else it is the default.
      const location = router.state.location
      const onCalendar = location.pathname.replace(/\/+$/, "") === "/calendar"
      const current = onCalendar ? parseCalendarSearch(location.search) : {}
      seq.current += 1
      setRequest({ seq: seq.current, event, at: Date.now() })
      void router.navigate({
        to: "/calendar",
        search: {
          view: current.view,
          count: current.count,
          date: toDateKey(event.start),
        },
      })
    },
    [router, user, spaceId]
  )

  const settle = useCallback((value: number) => {
    setRequest((current) => (current?.seq === value ? null : current))
  }, [])

  const controls = useMemo<SearchControls>(
    () => ({ isOpen, open, close, triggerRef }),
    [isOpen, open, close]
  )
  const reveal = useMemo<RevealControls>(
    () => ({ request, settle }),
    [request, settle]
  )

  return (
    <ControlsContext.Provider value={controls}>
      <RevealContext.Provider value={reveal}>
        {children}
        {isOpen
          ? createPortal(
              <SearchPalette onClose={close} onSelect={openResult} />,
              document.body
            )
          : null}
      </RevealContext.Provider>
    </ControlsContext.Provider>
  )
}
