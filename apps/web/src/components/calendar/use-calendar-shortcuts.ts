import { useEffect } from "react"

import type { CalendarNav } from "@/components/calendar/use-calendar-nav"

/** Inputs that take no text: a letter typed on them is still a command. */
const NON_TEXT_INPUTS = new Set([
  "radio",
  "checkbox",
  "button",
  "submit",
  "reset",
  "range",
  "color",
  "file",
  "image",
])

/** Fields where a letter is text, not a command. */
export function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target instanceof HTMLInputElement) {
    return !NON_TEXT_INPUTS.has(target.type)
  }
  return (
    target.isContentEditable ||
    target.closest("textarea, select, [contenteditable='true']") !== null
  )
}

/**
 * Widgets that already own the arrow keys while focus is inside them (the
 * view switch, a menu, a slider): ← and → must keep doing their job there.
 */
const ARROW_OWNERS =
  'input[type="radio"], input[type="range"], [role="menu"], [role="listbox"], [role="slider"], [role="tablist"]'

/**
 * A sheet, dialog, the phone drawer, a menu or a listbox is open: the page
 * behind is inert, and a menu's typeahead owns the letters.
 */
export function isOverlayOpen(): boolean {
  return (
    document.querySelector(
      '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]'
    ) !== null
  )
}

/** An event is being dragged (mouse, finger or keyboard): the drag owns the keys. */
export function isDragActive(): boolean {
  return document.querySelector("[data-drag], [data-dragging]") !== null
}

/** A held ← → J K steps at most this often, so the grid is not remounted 30 times a second. */
const REPEAT_STEP_MS = 120

/**
 * Keys for the calendar, with no modifier (⌘B for the sidebar is the shadcn
 * provider's own):
 *   T hoje · ← → (or J K) período anterior / próximo · D dia · W or S semana
 *   · M mês · N or C novo evento · E exportar
 * Nothing runs while typing, while an overlay is open, when another widget
 * already handled the key (`defaultPrevented`: the mini month's arrows), or
 * with a modifier held. Nothing is animated by the keys themselves: the grid
 * and the title answer them on their own.
 */
export function useCalendarShortcuts(
  nav: CalendarNav,
  newEvent: () => void,
  openExport: () => void
) {
  const { go, goToday, setView } = nav

  useEffect(() => {
    let lastStep = Number.NEGATIVE_INFINITY

    /** Navigates; auto-repeat is coalesced to one step per `REPEAT_STEP_MS`. */
    function step(event: KeyboardEvent, direction: -1 | 1) {
      const now = performance.now()
      if (event.repeat && now - lastStep < REPEAT_STEP_MS) return
      lastStep = now
      go(direction)
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing) return
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) {
        return
      }
      if (isTyping(event.target) || isOverlayOpen() || isDragActive()) return

      const key = event.key.toLowerCase()
      const target = event.target instanceof Element ? event.target : null

      switch (key) {
        case "arrowleft":
        case "arrowright":
          if (target?.closest(ARROW_OWNERS)) return
          step(event, key === "arrowleft" ? -1 : 1)
          break
        case "j":
          step(event, -1)
          break
        case "k":
          step(event, 1)
          break
        // Held keys repeat; a command that opens or switches should not.
        case "t":
          if (event.repeat) return
          goToday()
          break
        case "d":
          if (event.repeat) return
          setView("day")
          break
        case "w":
        case "s":
          if (event.repeat) return
          setView("week")
          break
        case "m":
          if (event.repeat) return
          setView("month")
          break
        case "n":
        case "c":
          if (event.repeat) return
          newEvent()
          break
        case "e":
          if (event.repeat) return
          openExport()
          break
        default:
          return
      }
      event.preventDefault()
    }

    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [go, goToday, setView, newEvent, openExport])
}
