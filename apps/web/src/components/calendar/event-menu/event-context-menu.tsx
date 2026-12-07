import {
  Suspense,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react"

import {
  ContextMenu,
  ContextMenuTrigger,
} from "@workspace/ui/components/context-menu"
import { useIsMobile } from "@workspace/ui/hooks/use-mobile"
import { cn } from "@workspace/ui/lib/utils"

import { useEventSheetActions } from "@/components/calendar/event-sheet/event-sheet-provider"
import { whenIdle } from "@/lib/idle"
import { lazyComponent } from "@/lib/lazy-component"
import type { VisibleEvent } from "@/lib/calendar/types"

/**
 * The popup (items, actions, keys) is its own chunk: nothing needs it before
 * the first right-click. Preloaded when the browser is idle and when the
 * pointer reaches the grid; a click that still beats it opens the menu as
 * soon as it arrives, at the same spot (the root already holds the press).
 */
const popup = lazyComponent(() =>
  import("./event-menu-popup").then((module) => module.EventMenuPopup)
)
const EventMenuPopup = popup.Component

/** The event cards carry their occurrence id here (see the views). */
const EVENT_SELECTOR = "[data-event-key]"

/** A touch-only device: no mouse or trackpad to right-click with. */
const TOUCH_ONLY = "(pointer: coarse) and (not (any-pointer: fine))"

function subscribe(onChange: () => void) {
  const list = window.matchMedia(TOUCH_ONLY)
  list.addEventListener("change", onChange)
  return () => list.removeEventListener("change", onChange)
}

function useTouchOnly() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(TOUCH_ONLY).matches,
    () => false
  )
}

/** A drag (mouse, finger or keyboard) is in flight: it owns the pointer. */
function isDragActive() {
  return document.querySelector("[data-drag], [data-dragging]") !== null
}

/** Base UI also opens on a long press; on a phone that press is the drag. */
function isTouch(event: Event) {
  return (
    event.type.startsWith("touch") ||
    (event instanceof PointerEvent && event.pointerType === "touch")
  )
}

type Opened = {
  event: VisibleEvent
  /** The card that was pressed: where the peek grows from, and focus returns. */
  element: HTMLElement
  open: boolean
}

/**
 * The right-click menu of every event card in `children`. One controlled menu
 * for the whole grid (not one per card): the pressed card is found from the
 * DOM target, by the occurrence id its `data-event-key` carries. A press that
 * is not on a card, a touch and a drag open nothing. Desktop only: on a
 * phone the long press is the drag, and the menu is switched off.
 */
export function EventContextMenu({
  events,
  className,
  children,
}: {
  events: readonly VisibleEvent[]
  className?: string
  children: ReactNode
}) {
  const mobile = useIsMobile()
  const touchOnly = useTouchOnly()
  const { markMenuEvent } = useEventSheetActions()
  const [menu, setMenu] = useState<Opened | null>(null)
  const enabled = !mobile && !touchOnly

  useEffect(() => (enabled ? whenIdle(popup.preload) : undefined), [enabled])
  // An action ran: the card or dialog it opened owns focus now.
  const handedOff = useRef(false)

  // The newest copy of the event, so the menu follows an edit; gone from the
  // grid (deleted, hidden), the menu closes and keeps its last copy to fade.
  const live = menu
    ? (events.find((event) => event.id === menu.event.id) ?? null)
    : null
  const open = menu !== null && menu.open && live !== null
  const activeId = open ? menu.event.id : null

  // The card shows as selected while its menu is open.
  useEffect(() => {
    markMenuEvent(activeId)
    return () => markMenuEvent(null)
  }, [activeId, markMenuEvent])

  const close = () =>
    setMenu((current) =>
      current?.open ? { ...current, open: false } : current
    )

  return (
    <ContextMenu
      open={open}
      disabled={!enabled}
      onOpenChange={(next, details) => {
        if (!next) {
          close()
          return
        }
        const native = details.event
        const element =
          native.target instanceof Element
            ? native.target.closest<HTMLElement>(EVENT_SELECTOR)
            : null
        const found = element
          ? events.find((event) => event.id === element.dataset.eventKey)
          : undefined
        if (!element || !found || isTouch(native) || isDragActive()) {
          details.cancel()
          return
        }
        handedOff.current = false
        setMenu({ event: found, element, open: true })
      }}
      onOpenChangeComplete={(next) => {
        if (!next) setMenu(null)
      }}
    >
      <ContextMenuTrigger
        // The grid's own element, not a wrapper: nothing about the layout moves.
        // Text stays selectable (the trigger would switch it off).
        className={cn("select-auto", className)}
        onPointerEnter={popup.preload}
        // Off a card the browser keeps its own menu: stopped before Base UI's
        // handler, and before its document listener cancels the native one.
        onContextMenuCapture={(event) => {
          popup.preload()
          if (
            !(event.target instanceof Element) ||
            !event.target.closest(EVENT_SELECTOR)
          ) {
            event.stopPropagation()
          }
        }}
      >
        {children}
      </ContextMenuTrigger>
      {menu ? (
        <Suspense fallback={null}>
          <EventMenuPopup
            event={live ?? menu.event}
            element={menu.element}
            handedOff={handedOff}
            open={open}
            onClose={close}
          />
        </Suspense>
      ) : null}
    </ContextMenu>
  )
}
