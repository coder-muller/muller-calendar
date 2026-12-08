import { useEffect, useRef, useState } from "react"

import { cn } from "@workspace/ui/lib/utils"

import { ActivityTimeline } from "@/components/calendar/event-sheet/activity-timeline"
import {
  FrameBack,
  HeaderWash,
} from "@/components/calendar/event-sheet/event-sheet-frame"
import { FrameClose } from "@/components/calendar/event-sheet/frame-controls"
import {
  HistoryError,
  TimelineSkeleton,
} from "@/components/calendar/event-sheet/history-states"
import { calendarColorStyle } from "@/lib/calendar/colors"
import { useEventActivity } from "@/lib/calendar/queries"
import type { VisibleEvent } from "@/lib/calendar/types"

/** The heading the deck labels the card by. */
export const HISTORY_TITLE_ID = "event-history-title"

/**
 * What the second card of the deck holds: who did what to this event, newest
 * first. The deck gives it its surface and its motion; this is only the
 * content. Its header mirrors the event's (title in display type, the
 * calendar's dot under it), with the way back on the left and the way out of
 * the whole sheet on the right.
 */
export function HistoryCard({
  event,
  open,
  onBack,
}: {
  event: VisibleEvent
  /** False while the card is sliding out. */
  open: boolean
  onBack: () => void
}) {
  const activity = useEventActivity(event.eventId)
  const backRef = useRef<HTMLButtonElement>(null)
  // The row before it has usually fetched already, so the card opens filled
  // and the timeline is carried by the card. Only an answer that arrives after
  // the card is open fades in, once, as a group.
  const [arrivesLate] = useState(() => activity.data === undefined)

  // Opening moves focus in, to the way back. (Going back is the sheet's job:
  // it returns focus to the row.)
  useEffect(() => {
    if (open) backRef.current?.focus({ preventScroll: true })
  }, [open])

  return (
    <>
      <header className="relative shrink-0">
        <HeaderWash color={event.calendar.color} />
        <div className="relative flex flex-col gap-2 px-4 pt-3 pb-3 sm:px-6 sm:pt-4">
          <div className="flex min-h-9 items-center justify-between gap-2">
            <FrameBack
              ref={backRef}
              onClick={onBack}
              className="-ml-2 sm:-ml-3"
            />
            <FrameClose className="-mr-2 sm:-mr-3" />
          </div>
          <h2
            id={HISTORY_TITLE_ID}
            className="font-display text-[22px] leading-tight font-medium tracking-tight sm:text-2xl"
          >
            Histórico
          </h2>
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <span
              aria-hidden
              className={cn(
                "size-2.5 shrink-0 rounded-full",
                calendarColorStyle(event.calendar.color).dot
              )}
            />
            <span className="truncate">{event.title}</span>
          </p>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom,0px)]">
        {activity.data ? (
          <div className={cn(arrivesLate && "animate-quiet-fade")}>
            <ActivityTimeline entries={activity.data} />
          </div>
        ) : activity.isError ? (
          <HistoryError
            onRetry={() => void activity.refetch()}
            retrying={activity.isFetching}
          />
        ) : (
          <TimelineSkeleton />
        )}
      </div>
    </>
  )
}
