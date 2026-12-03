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
function isTyping(target: EventTarget | null): boolean {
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

/** A sheet, dialog or the phone drawer is open: the page behind is inert. */
function isOverlayOpen(): boolean {
  return (
    document.querySelector('[role="dialog"], [role="alertdialog"]') !== null
  )
}

/**
 * Keys for the calendar, with no modifier (⌘B for the sidebar is the shadcn
 * provider's own):
 *   T hoje · ← → (or J K) período anterior / próximo · D dia · W or S semana
 *   · M mês · N or C novo evento
 * Nothing runs while typing, while an overlay is open, when another widget
 * already handled the key (`defaultPrevented`: the mini month's arrows), or
 * with a modifier held. Nothing is animated by the keys themselves: the grid
 * and the title answer them on their own.
 */
export function useCalendarShortcuts(nav: CalendarNav, newEvent: () => void) {
  const { go, goToday, setView } = nav

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing) return
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) {
        return
      }
      if (isTyping(event.target) || isOverlayOpen()) return

      const key = event.key.toLowerCase()
      const target = event.target instanceof Element ? event.target : null

      switch (key) {
        case "arrowleft":
        case "arrowright":
          if (target?.closest(ARROW_OWNERS)) return
          go(key === "arrowleft" ? -1 : 1)
          break
        case "j":
          go(-1)
          break
        case "k":
          go(1)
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
        default:
          return
      }
      event.preventDefault()
    }

    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [go, goToday, setView, newEvent])
}
