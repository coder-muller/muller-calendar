import { useQueryClient } from "@tanstack/react-query"
import { useEffect, useRef } from "react"

import { useIsMobile } from "@workspace/ui/hooks/use-mobile"

import { useEventSheetActions } from "@/components/calendar/event-sheet/event-sheet-provider"
import { useRevealRequest } from "@/components/search/search-provider"
import { useCalendars } from "@/lib/calendar/queries"
import type { CalendarEvent, VisibleEvent } from "@/lib/calendar/types"
import { queryKeys } from "@/lib/query-keys"
import { useActiveSpaceId } from "@/lib/spaces/use-active-space-id"

/** How long the event's element may take to appear after the jump. */
const WAIT_MS = 1500
/**
 * A request nobody picked up (the calendar never mounted, or was left before
 * the event showed) is dropped after this, so coming back later never opens it.
 */
const STALE_MS = 3_000
/** Frames the anchor must hold still before the card opens on it. */
const STILL_FRAMES = 2

/** The rendered, reachable element of an occurrence (not a folded or hidden copy). */
function findAnchor(id: string): HTMLElement | null {
  const found = document.querySelectorAll<HTMLElement>(
    `[data-event-key="${CSS.escape(id)}"]`
  )
  for (const element of found) {
    if (element.isConnected && element.closest("[inert]") === null) {
      return element
    }
  }
  return null
}

/**
 * After a search result is opened: waits for the calendar to draw the event
 * (the new range has to load first), then opens its quick card on it. Lives
 * under the event sheet's provider, which is why the search provider only
 * hands it a request. When the element never shows (behind "+N mais", say)
 * the details sheet opens instead; on a phone the card is a drawer and needs
 * no element.
 */
export function SearchReveal() {
  const reveal = useRevealRequest()
  const { openPeek, openEvent } = useEventSheetActions()
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()
  const calendars = useCalendars()
  const phone = useIsMobile()

  // Read when the frame loop needs them, so a render never restarts the wait.
  const latest = useRef({
    calendars: calendars.data,
    openPeek,
    openEvent,
    phone,
  })
  useEffect(() => {
    latest.current = { calendars: calendars.data, openPeek, openEvent, phone }
  })

  const request = reveal?.request ?? null
  const settle = reveal?.settle

  useEffect(() => {
    if (!request || !settle) return undefined
    const { seq, event, at } = request
    if (Date.now() - at > STALE_MS) {
      settle(seq)
      return undefined
    }
    const deadline = performance.now() + WAIT_MS
    let frame = 0
    let still = 0
    let lastTop = Number.NaN
    let lastLeft = Number.NaN

    /** The copy the calendar holds is the newest; the search's is the fallback. */
    /** The event to open, and whether the calendar itself still holds it. */
    function visibleEvent(): { event: VisibleEvent; known: boolean } | null {
      const calendar = latest.current.calendars?.find(
        (candidate) => candidate.id === event.calendarId
      )
      if (!calendar) return null
      let cached: CalendarEvent | undefined
      for (const [, list] of queryClient.getQueriesData<CalendarEvent[]>({
        queryKey: queryKeys.events(spaceId),
      })) {
        cached = list?.find((candidate) => candidate.id === event.id)
        if (cached) break
      }
      return {
        event: { ...(cached ?? event), calendar },
        known: cached !== undefined,
      }
    }

    function tick() {
      const found = visibleEvent()
      const target = found?.event ?? null
      const anchor = findAnchor(event.id)
      const late = performance.now() >= deadline

      if (target && anchor) {
        // Bring it on screen, then wait for the week's slide to stop moving.
        if (still === 0)
          anchor.scrollIntoView({ block: "nearest", inline: "nearest" })
        const rect = anchor.getBoundingClientRect()
        still =
          Math.abs(rect.top - lastTop) < 0.5 &&
          Math.abs(rect.left - lastLeft) < 0.5
            ? still + 1
            : 1
        lastTop = rect.top
        lastLeft = rect.left
        if (still >= STILL_FRAMES || late) {
          latest.current.openPeek(target, anchor)
          settle?.(seq)
          return
        }
      } else {
        still = 0
        if (late) {
          // An event the calendar does not hold (a recent since deleted, say)
          // is not opened from a stale copy: the jump to its day is enough.
          if (target && found?.known) {
            if (latest.current.phone) latest.current.openPeek(target, null)
            else latest.current.openEvent(target)
          }
          settle?.(seq)
          return
        }
      }
      frame = requestAnimationFrame(tick)
    }

    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [request, settle, queryClient, spaceId])

  return null
}
