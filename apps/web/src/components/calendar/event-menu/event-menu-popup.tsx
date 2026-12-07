import type { KeyboardEvent } from "react"

import { ContextMenuContent } from "@workspace/ui/components/context-menu"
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

/**
 * The popup of the event menu: its items, their actions and keys. Its own
 * chunk (see `event-context-menu.tsx`): nothing of it is needed until the
 * first right-click, so it loads after the first paint and on intent.
 */
export function EventMenuPopup({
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
