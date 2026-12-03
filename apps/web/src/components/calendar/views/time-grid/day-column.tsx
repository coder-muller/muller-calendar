import { memo } from "react"

import { cn } from "@workspace/ui/lib/utils"

import { formatDayLong, isWeekend } from "@/lib/calendar/dates"
import type { TimedPlacement } from "@/lib/calendar/layout"
import type { VisibleEvent } from "@/lib/calendar/types"

import { EventBlock } from "./event-block"

/**
 * One day of the grid: its weekend hatch and its event blocks. Memoized per
 * day, so the draft ghost, a drag preview or the now line never re-render it;
 * only a change in its own events, the open event or the dragged one does.
 */
export const DayColumn = memo(function DayColumn({
  day,
  placements,
  compact,
  today,
  activeEventId,
  draggingId,
  onOpenEvent,
}: {
  day: Date
  placements: TimedPlacement<VisibleEvent>[]
  compact: boolean
  today: boolean
  activeEventId: string | null
  draggingId: string | null
  onOpenEvent: (event: VisibleEvent) => void
}) {
  return (
    <div
      // A named group per day lets a screen reader walk the events day by day.
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
      role="group"
      aria-label={formatDayLong(day)}
      className={cn(
        "relative h-(--grid-height) border-l border-border",
        today && "bg-foreground/[0.02]"
      )}
    >
      {isWeekend(day) && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-hatch opacity-40"
        />
      )}
      {placements.map((placement) => (
        <EventBlock
          key={placement.item.id}
          placement={placement}
          compact={compact}
          active={placement.item.id === activeEventId}
          dragging={placement.item.id === draggingId}
          onOpen={onOpenEvent}
        />
      ))}
    </div>
  )
})
