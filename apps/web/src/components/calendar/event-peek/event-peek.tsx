import {
  useId,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
} from "react"

import { Drawer, DrawerContent } from "@workspace/ui/components/drawer"
import { Popover, PopoverContent } from "@workspace/ui/components/popover"
import { cn } from "@workspace/ui/lib/utils"

import {
  ACTION_ATTR,
  PeekCard,
  type PeekApi,
} from "@/components/calendar/event-peek/peek-card"
import { primaryMeetingLink } from "@/lib/calendar/links"
import type { VisibleEvent } from "@/lib/calendar/types"

/** The card of one event; kept while it fades out, then let go. */
export type PeekState = {
  event: VisibleEvent
  /** Where the popover grows from; a phone has no use for it. */
  anchor: HTMLElement | null
  /** Decided when it opened: a rotation must not swap the container. */
  mobile: boolean
  open: boolean
}

/** Any press on an event keeps the card: it is about to move to that event. */
const ANCHOR_SELECTOR = "[data-event-peek-anchor]"
const POPUP_MARK = "data-event-peek"

const POPUP_CLASS = cn(
  "max-h-[min(40rem,var(--available-height))] w-[21rem] max-w-[calc(100vw-1.5rem)] gap-0 overflow-y-auto overscroll-contain rounded-xl p-0 shadow-lg",
  // One entrance for the whole card, from the event it came from: 150ms in,
  // 100ms out, opacity and a 3% scale. No stagger inside (opened all day).
  "data-open:animate-none data-closed:animate-none",
  "transition-[opacity,scale] duration-150 ease-out-strong",
  "data-starting-style:scale-[calc(1-0.03*var(--motion-scale,1))] data-starting-style:opacity-0",
  "data-ending-style:scale-[calc(1-0.02*var(--motion-scale,1))] data-ending-style:opacity-0 data-ending-style:duration-100"
)

function withinAnchor(target: EventTarget | null | undefined) {
  return target instanceof Element && target.closest(ANCHOR_SELECTOR) !== null
}

/**
 * The card's own keys, on its popup: E edits (or shows the details), Delete
 * or Backspace asks to delete, Enter on the card itself joins the call, the
 * arrows walk the rows. A field or a modifier keeps its keys.
 */
function handleKeyDown(
  event: ReactKeyboardEvent<HTMLElement>,
  peek: { canDelete: boolean; meetingUrl: string | undefined },
  actions: { onEdit: () => void; onDelete: () => void },
  api: PeekApi | null
) {
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
  const target = event.target
  if (!(target instanceof Element)) return
  if (target.closest("input, textarea, [contenteditable='true']")) return

  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    // From anything that is not a row (the description toggle), the arrows
    // scroll the card: an open description can be taller than it.
    if (target !== event.currentTarget && !target.closest(`[${ACTION_ATTR}]`)) {
      return
    }
    event.preventDefault()
    // A view that is fading out is inert: its rows are not walked.
    const rows = [
      ...event.currentTarget.querySelectorAll<HTMLElement>(`[${ACTION_ATTR}]`),
    ].filter((row) => !row.closest("[inert]"))
    if (rows.length === 0) return
    const step = event.key === "ArrowDown" ? 1 : -1
    const index = rows.findIndex((row) => row === document.activeElement)
    const next =
      index < 0
        ? step > 0
          ? 0
          : rows.length - 1
        : (index + step + rows.length) % rows.length
    rows[next]?.focus()
    return
  }

  if (event.key === "ArrowLeft" && api?.back()) {
    event.preventDefault()
    return
  }

  if (event.repeat) return
  // The calendar list has no letter keys: only the arrows, Enter on a row, Esc.
  if (api?.isMoving()) return
  const key = event.key.toLowerCase()
  if (key === "d" && api?.duplicate) {
    event.preventDefault()
    api.duplicate()
  } else if (key === "h" && api) {
    event.preventDefault()
    api.history()
  } else if (key === "e") {
    event.preventDefault()
    actions.onEdit()
  } else if ((key === "delete" || key === "backspace") && peek.canDelete) {
    event.preventDefault()
    actions.onDelete()
  } else if (
    key === "enter" &&
    peek.meetingUrl &&
    target === event.currentTarget
  ) {
    event.preventDefault()
    window.open(peek.meetingUrl, "_blank", "noopener,noreferrer")
  }
}

/**
 * The quick card over an event: a popover anchored to it on a desk, a short
 * bottom drawer on a phone. Both containers stay mounted so each one's first
 * open still animates; only the one the card chose is ever open.
 */
export function EventPeek({
  peek,
  handoffRef,
  onClose,
  onClosed,
  onEdit,
  onDelete,
}: {
  peek: PeekState | null
  /** True while the card hands focus on (dialog, sheet): it is not pulled back. */
  handoffRef: RefObject<boolean>
  onClose: () => void
  /** The exit animation is over: the card may be let go. */
  onClosed: () => void
  onEdit: (event: VisibleEvent) => void
  onDelete: (event: VisibleEvent) => void
}) {
  const titleId = useId()
  const apiRef = useRef<PeekApi | null>(null)
  const event = peek?.event ?? null
  const mobile = peek?.mobile ?? false
  const open = peek?.open ?? false

  function onKeyDown(keyEvent: ReactKeyboardEvent<HTMLElement>) {
    if (!event) return
    handleKeyDown(
      keyEvent,
      {
        canDelete: event.canDelete,
        meetingUrl: primaryMeetingLink(event.links),
      },
      { onEdit: () => onEdit(event), onDelete: () => onDelete(event) },
      apiRef.current
    )
  }

  const card = event ? (
    <PeekCard
      // Another event is another card, swapped with no animation of its own.
      key={event.id}
      event={event}
      phone={mobile}
      active={open}
      titleId={titleId}
      apiRef={apiRef}
      onEdit={() => onEdit(event)}
      onDelete={() => onDelete(event)}
      onClose={onClose}
    />
  ) : null

  // Focus goes back to the event only after a key: handing off to the dialog
  // or the sheet, or a click elsewhere, must not leave it on the event (where
  // a later Delete would target it).
  const finalFocus = (closeType: string) =>
    handoffRef.current || closeType !== "keyboard"
      ? false
      : (peek?.anchor ?? true)

  return (
    <>
      <Popover
        open={open && !mobile}
        onOpenChange={(next, details) => {
          if (next) return
          // Esc leaves the calendar list before it closes the card.
          if (details.reason === "escape-key" && apiRef.current?.back()) {
            details.cancel()
            return
          }
          // A press on another event moves the card instead of closing it.
          const related =
            details.event instanceof FocusEvent
              ? details.event.relatedTarget
              : null
          if (
            (details.reason === "outside-press" ||
              details.reason === "focus-out") &&
            (withinAnchor(details.event.target) || withinAnchor(related))
          ) {
            details.cancel()
            return
          }
          onClose()
        }}
        onOpenChangeComplete={(next) => {
          if (!next) onClosed()
        }}
      >
        <PopoverContent
          {...{ [POPUP_MARK]: "" }}
          anchor={peek?.anchor}
          side="inline-end"
          align="start"
          sideOffset={8}
          collisionPadding={12}
          initialFocus={(openType) =>
            (openType !== "touch" &&
              document.querySelector<HTMLElement>(
                `[${POPUP_MARK}] [data-autofocus]`
              )) ||
            true
          }
          finalFocus={finalFocus}
          aria-labelledby={titleId}
          onKeyDown={onKeyDown}
          className={POPUP_CLASS}
        >
          {mobile ? null : card}
        </PopoverContent>
      </Popover>

      <Drawer
        open={open && mobile}
        onOpenChange={(next, details) => {
          if (next) return
          // Esc, or Android's back (a close watcher), leaves the calendar
          // list before it closes the card.
          if (
            (details.reason === "escape-key" ||
              details.reason === "close-watcher") &&
            apiRef.current?.back()
          ) {
            details.cancel()
            return
          }
          onClose()
        }}
        onOpenChangeComplete={(next) => {
          if (!next) onClosed()
        }}
        showSwipeHandle
      >
        <DrawerContent
          aria-labelledby={titleId}
          finalFocus={finalFocus}
          onKeyDown={onKeyDown}
          className="pb-[env(safe-area-inset-bottom,0px)]"
        >
          <div className="overflow-y-auto overscroll-contain">
            {mobile ? card : null}
          </div>
        </DrawerContent>
      </Drawer>
    </>
  )
}
