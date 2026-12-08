import { useQueryClient } from "@tanstack/react-query"
import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"
import { useReducedMotion } from "motion/react"
import { Suspense, useEffect, useMemo, useRef, useState } from "react"

import {
  parseDateKey,
  shiftAnchor,
  toDateKey,
  visibleDays,
  visibleRange,
} from "@/lib/calendar/dates"
import type { CalendarView } from "@/lib/calendar/dates"
import { EventContextMenu } from "@/components/calendar/event-menu/event-context-menu"
import { currentDay } from "@/components/calendar/use-calendar-nav"
import { useCompactWeek } from "@/components/calendar/use-compact-week"
import { eventsQueryOptions, useVisibleEvents } from "@/lib/calendar/queries"
import { queryKeys } from "@/lib/query-keys"
import { useActiveSpaceId } from "@/lib/spaces/use-active-space-id"
import { preloadEventPopups } from "@/components/calendar/event-sheet/lazy-parts"
import { whenIdle } from "@/lib/idle"

import { isMonthGridView, LazyMonthView, preloadMonthView } from "./lazy-month"
import { SwipePager } from "./swipe-pager"
import { TimeGridView } from "./time-grid/time-grid-view"

/** Only show the progress hairline when a load is slower than this. */
const HAIRLINE_DELAY_MS = 300

type Entrance = "none" | "fade" | "next" | "prev"

const ENTRANCE_CLASS: Record<Entrance, string> = {
  none: "",
  fade: "animate-quiet-fade",
  next: "animate-slide-in-next",
  prev: "animate-slide-in-prev",
}

/** Any event block, in any view (the peek card anchors to the same mark). */
const EVENT_SELECTOR = "[data-event-peek-anchor]"

function preloadOnEvent(event: { target: EventTarget }) {
  if (
    event.target instanceof Element &&
    event.target.closest(EVENT_SELECTOR) !== null
  ) {
    preloadEventPopups()
  }
}

/**
 * The calendar's body: fetches the visible window, warms the neighbouring
 * periods, and draws the time grid (day, week) or the month. A period change
 * slides in from the side it came from; switching view is a quiet crossfade.
 * On touch the whole area swipes between periods; on a desk, right-clicking
 * an event opens its menu.
 */
export function CalendarViews({
  view,
  anchor,
  count,
  direction,
  onNavigate,
  onOpenDay,
}: {
  view: CalendarView
  anchor: Date
  /** How many days or weeks a custom period spans. */
  count?: number
  /** The last navigation, for the slide direction. */
  direction: -1 | 0 | 1
  /** A swipe on a phone. */
  onNavigate: (direction: -1 | 1) => void
  /** Go to the day view of that day. */
  onOpenDay: (day: Date) => void
}) {
  const spaceId = useActiveSpaceId()
  const queryClient = useQueryClient()
  const compact = useCompactWeek()

  // Whatever identity the caller gives `anchor`, everything below depends on
  // the day it names.
  const anchorKey = toDateKey(anchor)
  const day = useMemo(
    () => parseDateKey(anchorKey) ?? currentDay(),
    [anchorKey]
  )
  const days = useMemo(
    () => visibleDays(view, day, { compact, count }),
    [view, day, compact, count]
  )
  const range = useMemo(
    () => visibleRange(view, day, { compact, count }),
    [view, day, compact, count]
  )

  const events = useVisibleEvents(range)

  // The month's code loads once the first screen is ready and the browser is
  // idle, and at once when it is the view on screen (a link, Back): its
  // instance would otherwise wait for the first screen before it showed.
  const monthGrid = isMonthGridView(view)
  useEffect(() => whenIdle(preloadMonthView), [])
  useEffect(() => {
    if (monthGrid) preloadMonthView()
  }, [monthGrid])

  // Warm the previous and next periods, so a tap on ‹ › or a swipe finds them.
  useEffect(() => {
    if (spaceId === null) {
      return
    }
    for (const step of [-1, 1] as const) {
      const neighbour = visibleRange(
        view,
        shiftAnchor(view, day, step, { compact, count }),
        { compact, count }
      )
      void queryClient.prefetchQuery(eventsQueryOptions(spaceId, neighbour))
    }
  }, [queryClient, spaceId, view, day, compact, count])

  // The entrance is decided once, when the content changes, and kept while it
  // is mounted: swapping the class later would replay the animation.
  // A custom period of another length is another kind of content, so the
  // length is part of both the key and the "same shape" check below.
  const shape = `${view}:${count ?? ""}`
  const contentKey = `${shape}:${days[0]?.getTime() ?? 0}`
  const [shown, setShown] = useState<{
    key: string
    shape: string
    entrance: Entrance
  }>({ key: contentKey, shape, entrance: "none" })
  if (shown.key !== contentKey) {
    const entrance: Entrance =
      shown.shape !== shape || direction === 0
        ? "fade"
        : direction > 0
          ? "next"
          : "prev"
    setShown({ key: contentKey, shape, entrance })
  }

  const loading = events.isPending
  const retry = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.events(spaceId) })
    void queryClient.invalidateQueries({
      queryKey: queryKeys.calendars(spaceId),
    })
  }

  return (
    <EventContextMenu
      events={events.data}
      className="relative flex h-full min-h-0 flex-1 flex-col"
    >
      {events.isFetching && !events.isPending ? <LoadingHairline /> : null}

      <SwipePager
        onNavigate={onNavigate}
        resetKey={contentKey}
        className="flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        <div
          key={contentKey}
          // The peek card and the scope dialog load when a pointer reaches an
          // event (hover, touch, press: a press may start a drag).
          onPointerOver={preloadOnEvent}
          onPointerDown={preloadOnEvent}
          onFocus={preloadOnEvent}
          aria-busy={events.isFetching}
          className={cn(
            "flex min-h-0 flex-1 flex-col",
            ENTRANCE_CLASS[shown.entrance]
          )}
        >
          {monthGrid ? (
            // Preloaded long before a click in practice; nothing to draw
            // until it arrives (the content's own fade covers the wait).
            <Suspense fallback={null}>
              <LazyMonthView
                days={days}
                dimOutsideMonth={view === "month"}
                anchor={day}
                events={events.data}
                loading={loading}
                onOpenDay={onOpenDay}
              />
            </Suspense>
          ) : (
            <TimeGridView
              days={days}
              events={events.data}
              onOpenDay={onOpenDay}
            />
          )}
        </div>
      </SwipePager>

      {events.isError ? (
        <div
          role="alert"
          className="absolute inset-x-4 top-3 z-30 mx-auto flex w-fit max-w-full animate-rise items-center gap-2 rounded-full border bg-card py-1 pr-1 pl-4 text-sm shadow-md"
        >
          <span className="min-w-0 truncate text-muted-foreground">
            Não foi possível carregar os eventos.
          </span>
          <Button
            variant="secondary"
            size="sm"
            className="h-11 shrink-0 rounded-full px-3"
            onClick={retry}
          >
            Tentar de novo
          </Button>
        </div>
      ) : null}
    </EventContextMenu>
  )
}

/**
 * A 1px indeterminate bar along the top while a window loads. It waits 300ms
 * before showing, so a fast load shows nothing. Mounted only while fetching,
 * so the wait restarts for every load. Compositor-only motion: the bar slides
 * (or just pulses, under reduced motion).
 */
function LoadingHairline() {
  const [visible, setVisible] = useState(false)
  const barRef = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion() ?? false

  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), HAIRLINE_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    const bar = barRef.current
    if (!visible || !bar) {
      return undefined
    }
    const animation = reduced
      ? bar.animate([{ opacity: 0.25 }, { opacity: 0.7 }], {
          duration: 900,
          iterations: Infinity,
          direction: "alternate",
          easing: "ease-in-out",
        })
      : bar.animate(
          [
            { transform: "translateX(-100%)" },
            { transform: "translateX(333%)" },
          ],
          { duration: 1300, iterations: Infinity, easing: "linear" }
        )
    return () => animation.cancel()
  }, [visible, reduced])

  if (!visible) {
    return null
  }

  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 top-0 z-20 h-px animate-quiet-fade overflow-hidden"
    >
      <div
        ref={barRef}
        className={cn("h-px bg-foreground/60", reduced ? "w-full" : "w-[30%]")}
      />
    </div>
  )
}
