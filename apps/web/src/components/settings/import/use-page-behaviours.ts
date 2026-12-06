import { useEffect, useState } from "react"

import {
  isOverlayOpen,
  isTyping,
} from "@/components/calendar/use-calendar-shortcuts"

/**
 * Pressing `i` (no modifier, not while typing, not over a dialog or menu)
 * runs `onPress`, like "Importar XML" in Checkout.
 */
export function useImportHotkey(onPress: () => void, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return undefined
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "i" || event.repeat) return
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (event.defaultPrevented) return
      if (isTyping(event.target) || isOverlayOpen()) return
      event.preventDefault()
      onPress()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [enabled, onPress])
}

/**
 * Files dragged anywhere over the page: `dragging` lights the card up and a
 * drop hands the files over. While disabled a drop is still swallowed, so a
 * miss never makes the browser open the file in place of the app.
 */
export function useFileDrop(onDrop: (files: File[]) => void, enabled: boolean) {
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    let depth = 0
    const hasFiles = (event: DragEvent) =>
      event.dataTransfer?.types.includes("Files") ?? false

    const onEnter = (event: DragEvent) => {
      if (!enabled || !hasFiles(event)) return
      depth += 1
      setDragging(true)
    }
    const onOver = (event: DragEvent) => {
      if (hasFiles(event)) event.preventDefault()
    }
    const onLeave = (event: DragEvent) => {
      if (!enabled || !hasFiles(event)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setDragging(false)
    }
    const onDropped = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      depth = 0
      setDragging(false)
      if (enabled) onDrop(Array.from(event.dataTransfer?.files ?? []))
    }

    window.addEventListener("dragenter", onEnter)
    window.addEventListener("dragover", onOver)
    window.addEventListener("dragleave", onLeave)
    window.addEventListener("drop", onDropped)
    return () => {
      window.removeEventListener("dragenter", onEnter)
      window.removeEventListener("dragover", onOver)
      window.removeEventListener("dragleave", onLeave)
      window.removeEventListener("drop", onDropped)
      depth = 0
    }
  }, [enabled, onDrop])

  return enabled && dragging
}

/** Closing the tab mid-import would leave the last calendars half done. */
export function useLeaveGuard(active: boolean) {
  useEffect(() => {
    if (!active) return undefined
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
    }
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [active])
}
