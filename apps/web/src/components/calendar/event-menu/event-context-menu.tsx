import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
} from "react"

import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuTrigger,
} from "@workspace/ui/components/context-menu"
import { useIsMobile } from "@workspace/ui/hooks/use-mobile"
import { cn } from "@workspace/ui/lib/utils"

import {
  canDuplicateIn,
  moveTargets,
  useEventActions,
} from "@/components/calendar/event-actions/use-event-actions"
import { writableCalendars } from "@/components/calendar/event-sheet/calendar-memory"
import { useEventSheetActions } from "@/components/calendar/event-sheet/event-sheet-provider"
import { describeLink, primaryMeetingLink } from "@/lib/calendar/links"
import { useCalendars } from "@/lib/calendar/queries"
import type { VisibleEvent } from "@/lib/calendar/types"

import { MenuGroups, POPUP_CLASS, type MenuModel } from "./menu-parts"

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
      disabled={mobile || touchOnly}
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
        // Off a card the browser keeps its own menu: stopped before Base UI's
        // handler, and before its document listener cancels the native one.
        onContextMenuCapture={(event) => {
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
        <EventMenuContent
          event={live ?? menu.event}
          element={menu.element}
          handedOff={handedOff}
          open={open}
          onClose={close}
        />
      ) : null}
    </ContextMenu>
  )
}

function EventMenuContent({
  event,
  element,
  handedOff,
  open,
  onClose,
}: {
  event: VisibleEvent
  element: HTMLElement
  handedOff: { current: boolean }
  /** False while it fades out: its keys must not run an action again. */
  open: boolean
  onClose: () => void
}) {
  const { openPeek, openEvent, openHistory, requestDelete } =
    useEventSheetActions()
  const { duplicate, moveTo, copyMeetingLink } = useEventActions()
  const calendars = useCalendars()

  const writable = writableCalendars(calendars.data ?? [])
  const url = primaryMeetingLink(event.links)

  /** Every action hands focus on: the menu must not pull it back. */
  const act = (action: () => void) => () => {
    handedOff.current = true
    action()
  }

  const model: MenuModel = {
    event,
    meeting: url ? { url, label: describeLink(url).label } : null,
    canDuplicate: canDuplicateIn(event, writable),
    targets: moveTargets(event, writable),
    open: act(() => {
      // The card may have been redrawn while the menu was open.
      const anchor = element.isConnected
        ? element
        : document.querySelector<HTMLElement>(
            `[data-event-key="${CSS.escape(event.id)}"]`
          )
      openPeek(event, anchor)
    }),
    edit: act(() => openEvent(event)),
    join: act(() => {
      if (url) window.open(url, "_blank", "noopener,noreferrer")
    }),
    copyLink: act(() => {
      if (url) void copyMeetingLink(url)
    }),
    duplicate: act(() => void duplicate(event)),
    move: (calendarId) => act(() => void moveTo(event, calendarId))(),
    history: act(() => openHistory(event)),
    remove: act(() => requestDelete(event)),
  }

  // The menu's own keys. Captured, so Base UI's typeahead never eats the
  // letters. The submenu is a portal: its keys stay its own.
  function onKeyDownCapture(e: KeyboardEvent<HTMLElement>) {
    if (!open) return
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.repeat) return
    if (e.nativeEvent.isComposing) return
    if (!(e.target instanceof Node) || !e.currentTarget.contains(e.target)) {
      return
    }
    const key = e.key.toLowerCase()
    let run: (() => void) | null = null
    if (key === "e") run = model.edit
    else if (key === "d" && model.canDuplicate) run = model.duplicate
    else if (key === "h") run = model.history
    else if ((key === "delete" || key === "backspace") && event.canDelete) {
      run = model.remove
    } else if (key === "enter" && e.target === e.currentTarget) {
      run = model.open
    }
    if (!run) return
    e.preventDefault()
    e.stopPropagation()
    run()
    onClose()
  }

  // Focus goes back to the card only after a key (Esc): a mouse press
  // elsewhere, or an action that opened something, must not leave it there.
  const finalFocus = (closeType: string) =>
    handedOff.current || closeType !== "keyboard"
      ? false
      : element.isConnected
        ? element
        : true

  return (
    <ContextMenuContent
      aria-label={`Ações de ${event.title.trim() || "Sem título"}`}
      className={cn(POPUP_CLASS, "w-56")}
      finalFocus={finalFocus}
      onKeyDownCapture={onKeyDownCapture}
    >
      <MenuGroups model={model} />
    </ContextMenuContent>
  )
}
