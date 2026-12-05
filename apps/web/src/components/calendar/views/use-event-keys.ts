import { useCallback, type KeyboardEvent } from "react"

import { useEventSheetActions } from "@/components/calendar/event-sheet/event-sheet-provider"
import type { VisibleEvent } from "@/lib/calendar/types"

export type EventKeyAction = "edit" | "delete"

type KeyLike = Pick<
  KeyboardEvent,
  "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey" | "repeat"
> & { nativeEvent: { isComposing: boolean } }

/** What a key does on a focused event; null when it is not ours. */
export function eventKeyAction(
  event: KeyLike,
  canDelete: boolean
): EventKeyAction | null {
  if (
    event.metaKey ||
    event.ctrlKey ||
    event.altKey ||
    event.shiftKey ||
    event.repeat ||
    event.nativeEvent.isComposing
  ) {
    return null
  }
  if (event.key === "e" || event.key === "E") {
    return "edit"
  }
  if ((event.key === "Delete" || event.key === "Backspace") && canDelete) {
    return "delete"
  }
  return null
}

/** A drag (mouse, finger or keyboard) is in flight: it owns the keys. */
function isDragActive(): boolean {
  return document.querySelector("[data-drag], [data-dragging]") !== null
}

type KeyHandler = (event: KeyboardEvent<HTMLElement>) => void

/**
 * `onKeyDown` for a focused event: E opens the edit sheet, Delete or
 * Backspace asks to delete. It composes with dnd-kit's own handler (Space
 * lifts, Enter ends or opens), which always runs first and is never dropped.
 * Handled keys `preventDefault`, so the global shortcuts (E = export) skip
 * them. Depends only on the provider's stable actions and the event.
 */
export function useEventKeys(
  event: VisibleEvent | null,
  dndOnKeyDown?: unknown
): KeyHandler {
  const { openEvent, requestDelete } = useEventSheetActions()

  return useCallback(
    (e) => {
      if (typeof dndOnKeyDown === "function") {
        Reflect.apply(dndOnKeyDown, undefined, [e])
      }
      if (!event || e.defaultPrevented || isDragActive()) {
        return
      }
      const action = eventKeyAction(e, event.canDelete)
      if (action === null) {
        return
      }
      e.preventDefault()
      if (action === "edit") {
        openEvent(event)
      } else {
        requestDelete(event)
      }
    },
    [event, dndOnKeyDown, openEvent, requestDelete]
  )
}
