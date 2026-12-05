import { memo } from "react"
import { useDroppable } from "@dnd-kit/core"

import { cn } from "@workspace/ui/lib/utils"

import { formatDayLong, isWeekend, toDateKey } from "@/lib/calendar/dates"
import type { DayOverflow, TimedPlacement } from "@/lib/calendar/layout"
import type { VisibleEvent } from "@/lib/calendar/types"

import { EventBlock } from "./event-block"
import { OverflowPill } from "./overflow-pill"
import { dayDroppableId } from "./use-event-dnd"

/**
 * One day of the grid: its weekend hatch and its event blocks. Memoized per
 * day, so the draft ghost, a drag preview or the now line never re-render it;
 * only a change in its own events, the open event or the dragged one does.
 */
export const DayColumn = memo(function DayColumn({
  day,
  placements,
  overflow,
  compact,
  today,
  activeEventId,
  draggingId,
  landing,
  resizeId,
  resizeHeight,
  reduce,
  onOpenEvent,
  onOpenDay,
}: {
  day: Date
  placements: TimedPlacement<VisibleEvent>[]
  /** Narrow columns: what crowded clusters could not show. */
  overflow: DayOverflow[]
  compact: boolean
  today: boolean
  activeEventId: string | null
  /** The event being moved: its block waits as a placeholder. */
  draggingId: string | null
  /** Released, and the lifted card is still settling. */
  landing: boolean
  /** The event whose bottom edge is being dragged, and its pixel height. */
  resizeId: string | null
  resizeHeight: number | null
  reduce: boolean
  onOpenEvent: (event: VisibleEvent, anchor: HTMLElement) => void
  onOpenDay: (day: Date) => void
}) {
  const { setNodeRef } = useDroppable({ id: dayDroppableId(day) })

  return (
    <div
      ref={setNodeRef}
      data-day={toDateKey(day)}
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
          dragPhase={
            placement.item.id === draggingId
              ? landing
                ? "landing"
                : "active"
              : null
          }
          resizeHeight={placement.item.id === resizeId ? resizeHeight : null}
          reduce={reduce}
          onOpen={onOpenEvent}
        />
      ))}
      {overflow.map((entry) => (
        <OverflowPill
          key={entry.top}
          day={day}
          overflow={entry}
          onOpenDay={onOpenDay}
        />
      ))}
    </div>
  )
})
