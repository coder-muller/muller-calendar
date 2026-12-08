import { useRouter } from "@tanstack/react-router"
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  Suspense,
  type ReactNode,
  type RefObject,
} from "react"
import { createPortal } from "react-dom"

import { toast } from "@/lib/toast"

import {
  isDragActive,
  isOverlayOpen,
  isTyping,
} from "@/components/calendar/use-calendar-shortcuts"
import { IS_MAC } from "@/components/search/modifier"
import { rememberRecent, toRecent } from "@/components/search/recent-events"
import type {
  CommandAction,
  CommandIntent,
} from "@/components/search/command-types"
import {
  LazySearchPalette,
  preloadSearchPalette,
} from "@/components/search/lazy-search-palette"
import { useTheme } from "@/components/theme-provider"
import { useSignOut } from "@/lib/account/mutations"
import { apiErrorMessage } from "@/lib/api"
import { whenIdle } from "@/lib/idle"
import { useSessionUser } from "@/lib/auth/use-session-user"
import { toDateKey } from "@/lib/calendar/dates"
import { parseCalendarSearch } from "@/lib/calendar/search"
import type { CalendarEvent } from "@/lib/calendar/types"
import { useSetActiveSpace } from "@/lib/spaces/space-mutations"
import { useActiveSpaceId } from "@/lib/spaces/use-active-space-id"

/** A result that was opened and is waiting to be shown on the calendar. */
export type RevealRequest = {
  seq: number
  event: CalendarEvent
  /** When it was made: one that nobody picked up for a while is dropped. */
  at: number
}

/** A command that asked a page to do something, waiting for that page. */
export type IntentRequest = {
  seq: number
  intent: CommandIntent
  /** For "new-event-from-template": the template to apply. */
  templateId?: string
  /** When it was made: one nobody picked up for a while is dropped. */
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

type IntentControls = {
  request: IntentRequest | null
  settle: (seq: number) => void
}

/** How long a page has to pick an intent up (it may have to load first). */
const INTENT_STALE_MS = 5_000
/** How long a section may take to show before the jump gives up. */
const SECTION_WAIT_MS = 2_000

const IntentContext = createContext<IntentControls | null>(null)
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
 * Runs `handler` once when the palette asks for `intent` (and `enabled`):
 * the page that owns the dialog or panel calls this, so nothing is lifted out
 * of it. Needs no memoized handler. A no-op outside the provider. With
 * `settle` false the request stays for whoever mounts later (a drawer's
 * content, say) and is dropped only when it goes stale.
 */
export function useCommandIntent(
  intent: CommandIntent,
  handler: (request: IntentRequest) => void,
  enabled = true,
  settleRequest = true
) {
  const controls = useContext(IntentContext)
  const latest = useRef(handler)
  useEffect(() => {
    latest.current = handler
  })

  const request = controls?.request ?? null
  const settle = controls?.settle

  useEffect(() => {
    if (!request || !settle || request.intent !== intent) return undefined
    const { seq, at } = request
    if (Date.now() - at > INTENT_STALE_MS) {
      settle(seq)
      return undefined
    }
    if (!enabled) return undefined
    // Next frame: the palette is gone and its focus handover has finished.
    const frame = requestAnimationFrame(() => {
      if (settleRequest) settle(seq)
      latest.current(request)
    })
    return () => cancelAnimationFrame(frame)
  }, [request, settle, intent, enabled, settleRequest])
}

let sectionToken = 0
let sectionFrame = 0

/** Brings a section of the page it just went to into view, once it exists. */
function scrollToSection(id: string) {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
  const deadline = performance.now() + SECTION_WAIT_MS
  // A newer jump replaces the one still waiting, so it cannot fire later.
  cancelAnimationFrame(sectionFrame)
  const token = ++sectionToken
  function tick() {
    if (token !== sectionToken) return
    const element = document.getElementById(id)
    if (element) {
      element.scrollIntoView({
        block: "start",
        behavior: reduce ? "auto" : "smooth",
      })
      return
    }
    if (performance.now() < deadline) sectionFrame = requestAnimationFrame(tick)
  }
  sectionFrame = requestAnimationFrame(tick)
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
 * (⌘K / Ctrl+K toggles; Shift+⌘+, goes to the space settings; "/" opens outside a text field and with nothing else
 * open), and what happens to a result that is opened.
 */
export function SearchProvider({ children }: { children: ReactNode }) {
  const router = useRouter()
  const user = useSessionUser()
  const spaceId = useActiveSpaceId()
  const [isOpen, setIsOpen] = useState(false)
  const [request, setRequest] = useState<RevealRequest | null>(null)
  const [intentRequest, setIntentRequest] = useState<IntentRequest | null>(null)
  const { setTheme } = useTheme()
  // The mutation objects change identity with every state change; these don't.
  const { mutateAsync: setActiveSpace } = useSetActiveSpace()
  const { mutate: signOut } = useSignOut()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const restoreFocus = useRef(true)
  const wasOpen = useRef(false)
  const seq = useRef(0)

  // The palette's code loads after first paint, so ⌘K finds it in memory.
  useEffect(() => whenIdle(preloadSearchPalette), [])

  const open = useCallback(() => {
    preloadSearchPalette()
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
        preloadSearchPalette()
        restoreFocus.current = true
        setIsOpen((value) => !value)
        return
      }
      // Shift turns `key` into "<" on many layouts: match the physical key.
      if (
        event.code === "Comma" &&
        event.shiftKey &&
        !event.altKey &&
        (IS_MAC
          ? event.metaKey && !event.ctrlKey
          : event.ctrlKey && !event.metaKey)
      ) {
        event.preventDefault()
        if (event.repeat) return
        if (isForeignModalOpen()) return
        restoreFocus.current = false
        setIsOpen(false)
        void router.navigate({ to: "/settings/space" })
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
  }, [open, router])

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

  const runCommand = useCallback(
    (action: CommandAction) => {
      // The palette drills into a sub-list itself and stays open.
      if (action.type === "page") return
      // A theme change and the sidebar toggle leave you where you were;
      // everything else goes somewhere, so focus is not given back to the
      // header button.
      restoreFocus.current =
        action.type === "theme" ||
        (action.type === "intent" && action.intent === "toggle-sidebar")
      setIsOpen(false)

      const location = router.state.location
      const onCalendar = location.pathname.replace(/\/+$/, "") === "/calendar"
      const current = onCalendar ? parseCalendarSearch(location.search) : {}

      switch (action.type) {
        case "navigate": {
          void router
            .navigate({ to: action.to, hash: action.hash })
            .then(() => {
              if (action.hash) scrollToSection(action.hash)
            })
          return
        }
        case "view": {
          void router.navigate({
            to: "/calendar",
            search: { view: action.view, date: current.date },
          })
          return
        }
        case "today": {
          void router.navigate({
            to: "/calendar",
            search: { view: current.view, count: current.count },
          })
          return
        }
        case "theme": {
          setTheme(action.theme)
          return
        }
        case "space": {
          if (action.spaceId === spaceId) return
          void (async () => {
            try {
              await setActiveSpace({ spaceId: action.spaceId })
              await router.navigate({ to: "/calendar" })
            } catch (error) {
              toast.error(
                apiErrorMessage(
                  error,
                  "Não foi possível trocar de espaço. Tente novamente."
                )
              )
            }
          })()
          return
        }
        case "sign-out": {
          signOut(undefined, {
            onError: (error) =>
              toast.error(
                apiErrorMessage(
                  error,
                  "Não foi possível sair. Tente novamente."
                )
              ),
          })
          return
        }
        case "template": {
          seq.current += 1
          setIntentRequest({
            seq: seq.current,
            intent: "new-event-from-template",
            templateId: action.templateId,
            at: Date.now(),
          })
          if (!onCalendar) void router.navigate({ to: "/calendar", search: {} })
          return
        }
        case "intent": {
          seq.current += 1
          setIntentRequest({
            seq: seq.current,
            intent: action.intent,
            at: Date.now(),
          })
          switch (action.intent) {
            case "new-event":
            case "new-event-from-template":
            case "new-calendar":
            case "export":
            case "toggle-sidebar":
              if (!onCalendar) {
                void router.navigate({ to: "/calendar", search: {} })
              }
              return
            case "invite-member":
              void router.navigate({ to: "/settings/members" })
              return
            case "add-passkey":
              void router
                .navigate({ to: "/settings/account", hash: "passkeys" })
                .then(() => scrollToSection("passkeys"))
              return
            case "create-space":
              return
            default: {
              action.intent satisfies never
              return
            }
          }
        }
      }
    },
    [router, setTheme, setActiveSpace, signOut, spaceId]
  )

  const settleIntent = useCallback((value: number) => {
    setIntentRequest((current) => (current?.seq === value ? null : current))
  }, [])

  // An intent nobody picked up is dropped, so it never fires much later.
  useEffect(() => {
    if (!intentRequest) return undefined
    const timer = window.setTimeout(
      () => settleIntent(intentRequest.seq),
      INTENT_STALE_MS
    )
    return () => window.clearTimeout(timer)
  }, [intentRequest, settleIntent])

  const intents = useMemo<IntentControls>(
    () => ({ request: intentRequest, settle: settleIntent }),
    [intentRequest, settleIntent]
  )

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
        <IntentContext.Provider value={intents}>
          {children}
          {isOpen
            ? createPortal(
                <Suspense fallback={null}>
                  <LazySearchPalette
                    onClose={close}
                    onSelect={openResult}
                    onCommand={runCommand}
                  />
                </Suspense>,
                document.body
              )
            : null}
        </IntentContext.Provider>
      </RevealContext.Provider>
    </ControlsContext.Provider>
  )
}
