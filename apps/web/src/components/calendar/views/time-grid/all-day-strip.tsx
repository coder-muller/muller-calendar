import { memo, useRef, useState, type CSSProperties } from "react"
import {
  IconChevronLeft,
  IconChevronRight,
  IconChevronUp,
} from "@tabler/icons-react"
import type { CalendarColor } from "api/calendar-shared"

import { cn } from "@workspace/ui/lib/utils"

import { useCanCreateEvent } from "@/components/calendar/event-sheet/use-can-create-event"
import { calendarColorStyle } from "@/lib/calendar/colors"
import { addDays, formatDayLong, isWeekend } from "@/lib/calendar/dates"
import { layoutLanes, type LanePlacement } from "@/lib/calendar/layout"
import type { VisibleEvent } from "@/lib/calendar/types"

import { RepeatGlyph } from "../repeat-glyph"
import { useEventKeys } from "../use-event-keys"
import { MAX_LANES } from "./geometry"

export type AllDayDraft = {
  start: Date
  end: Date
  color: CalendarColor | null
}

const LANE_PADDING = 8

function stripStyle(lanes: number): CSSProperties & Record<"--strip", string> {
  return {
    "--strip": `calc(var(--lane) * ${lanes} + ${LANE_PADDING}px)`,
  }
}

function columnsOf(count: number): CSSProperties {
  return { gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }
}

/**
 * The strip under the header for all-day and multi-day events. It is always
 * at least one lane tall, so the first all-day event never makes the grid
 * jump. More than `MAX_LANES` lanes fold behind a "+N" toggle in the gutter:
 * the strip's height eases open first and the extra lanes fade in after it,
 * staggered; closing fades them out at once while the height follows.
 */
export const AllDayStrip = memo(function AllDayStrip({
  days,
  lanes,
  draft,
  activeEventId,
  onOpenEvent,
  onCreate,
}: {
  days: Date[]
  lanes: LanePlacement<VisibleEvent>[]
  draft: AllDayDraft | null
  activeEventId: string | null
  onOpenEvent: (event: VisibleEvent, anchor: HTMLElement) => void
  onCreate: (day: Date) => void
}) {
  const [expanded, setExpanded] = useState(false)
  const canCreate = useCanCreateEvent()
  // A finger creates with one tap; a mouse or pen needs a double click, so
  // the first click of the pair has nothing to flash.
  const pointerType = useRef("mouse")

  const laneCount = lanes.reduce((max, lane) => Math.max(max, lane.lane + 1), 0)
  const hiddenCount = lanes.filter((lane) => lane.lane >= MAX_LANES).length
  const foldable = laneCount > MAX_LANES

  const ghost = draft
    ? layoutLanes(
        [
          {
            id: "draft",
            start: draft.start,
            end:
              draft.end.getTime() > draft.start.getTime()
                ? draft.end
                : addDays(draft.start, 1),
          },
        ],
        days
      )[0]
    : undefined
  const ghostLane = expanded ? laneCount : Math.min(laneCount, MAX_LANES - 1)

  // Nothing in the strip: a phone keeps only a slim tap target for creating.
  const empty = laneCount === 0 && !ghost

  const visibleLanes = Math.max(
    1,
    expanded ? laneCount : Math.min(laneCount, MAX_LANES),
    ghost ? ghostLane + 1 : 0
  )

  return (
    <div
      className="grid"
      style={{ gridTemplateColumns: "var(--gutter) minmax(0, 1fr)" }}
    >
      <div className="flex items-end justify-end pr-1 pb-1">
        {foldable && (
          <button
            type="button"
            aria-expanded={expanded}
            aria-label={
              expanded
                ? "Recolher eventos de dia inteiro"
                : `Mostrar mais ${hiddenCount} eventos de dia inteiro`
            }
            onClick={() => setExpanded((value) => !value)}
            className="relative flex h-5 min-w-6 items-center justify-center rounded-md px-1 font-mono text-[11px] text-muted-foreground tabular-nums transition-[background-color,color,transform] duration-150 ease-[var(--ease-out-strong)] outline-none before:absolute before:-inset-2 hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97]"
          >
            {expanded ? (
              <IconChevronUp className="size-3.5" />
            ) : (
              `+${hiddenCount}`
            )}
          </button>
        )}
      </div>

      <div
        className={cn(
          "relative h-(--strip) overflow-hidden transition-[height] duration-200 ease-[var(--ease-out-strong)]",
          empty && "max-md:h-6"
        )}
        style={stripStyle(visibleLanes)}
      >
        <div className="absolute inset-0 grid" style={columnsOf(days.length)}>
          {days.map((day) => (
            <button
              key={day.getTime()}
              type="button"
              tabIndex={-1}
              disabled={!canCreate}
              aria-label={
                canCreate
                  ? `Novo evento de dia inteiro, ${formatDayLong(day)}`
                  : formatDayLong(day)
              }
              onPointerDown={(event) => {
                pointerType.current = event.pointerType
              }}
              onClick={() => {
                if (pointerType.current === "touch") {
                  onCreate(day)
                }
              }}
              onDoubleClick={() => {
                if (pointerType.current !== "touch") {
                  onCreate(day)
                }
              }}
              className={cn(
                "relative border-l border-border transition-colors duration-150 outline-none enabled:hover:bg-muted/50 enabled:active:bg-muted/70"
              )}
            >
              {isWeekend(day) && (
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-0 bg-hatch opacity-40"
                />
              )}
            </button>
          ))}
        </div>

        <div
          className="pointer-events-none relative grid auto-rows-(--lane) gap-x-0 py-1"
          style={columnsOf(days.length)}
        >
          {lanes.map((placement) => {
            const folded = !expanded && placement.lane >= MAX_LANES
            return (
              <LaneBar
                key={placement.item.id}
                placement={placement}
                active={placement.item.id === activeEventId}
                folded={folded}
                delay={expanded ? 80 + (placement.lane - MAX_LANES) * 30 : 0}
                onOpen={onOpenEvent}
              />
            )
          })}
          {ghost && draft && (
            <div
              aria-hidden
              className={cn(
                "relative z-10 mx-0.5 my-px animate-pop-in rounded-md border-l-[3px] bg-card",
                draft.color
                  ? calendarColorStyle(draft.color).accent
                  : "border-foreground/30",
                ghost.continuesBefore && "rounded-l-none",
                ghost.continuesAfter && "rounded-r-none"
              )}
              style={{
                gridColumn: `${ghost.startIndex + 1} / ${ghost.endIndex + 2}`,
                gridRow: ghostLane + 1,
              }}
            >
              <span
                className={cn(
                  "absolute inset-0 rounded-[inherit]",
                  draft.color
                    ? calendarColorStyle(draft.color).soft
                    : "bg-foreground/[0.06]"
                )}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  )
})

const LaneBar = memo(function LaneBar({
  placement,
  active,
  folded,
  delay,
  onOpen,
}: {
  placement: LanePlacement<VisibleEvent>
  active: boolean
  /** Hidden behind the "+N" toggle: faded out and out of the tab order. */
  folded: boolean
  delay: number
  onOpen: (event: VisibleEvent, anchor: HTMLElement) => void
}) {
  const { item: event, continuesBefore, continuesAfter } = placement
  const style = calendarColorStyle(event.calendar.color)
  const title = event.title.trim() || "Sem título"
  const onKeyDown = useEventKeys(event)

  // The wrapper owns the fade (and its stagger), so the delay never leaks
  // into the button's own hover and press transitions.
  return (
    <div
      className={cn(
        "pointer-events-none flex min-w-0 transition-opacity duration-150 ease-[var(--ease-out-strong)]",
        folded && "opacity-0"
      )}
      style={{
        gridColumn: `${placement.startIndex + 1} / ${placement.endIndex + 2}`,
        gridRow: placement.lane + 1,
        transitionDelay: `${delay}ms`,
      }}
    >
      <button
        type="button"
        inert={folded}
        aria-label={`${title}, ${event.calendar.name}${event.series ? ", repete" : ""}`}
        aria-haspopup="dialog"
        data-event-peek-anchor=""
        data-event-key={event.id}
        onClick={(e) => onOpen(event, e.currentTarget)}
        onKeyDown={onKeyDown}
        className={cn(
          "pointer-events-auto relative mx-0.5 my-px flex min-w-0 flex-1 items-center gap-1 overflow-hidden rounded-md bg-card px-1.5 text-left text-xs font-medium outline-none",
          "transition-[transform,box-shadow] duration-150 ease-[var(--ease-out-strong)] hover:shadow-sm focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.98]",
          continuesBefore
            ? "rounded-l-none pl-1"
            : cn("border-l-[3px]", style.accent),
          continuesAfter && "rounded-r-none pr-1",
          active && cn("shadow-sm ring-2", style.ring)
        )}
      >
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-0 rounded-[inherit]",
            style.soft
          )}
        />
        {continuesBefore && (
          <IconChevronLeft
            aria-hidden
            className="relative size-3 shrink-0 text-muted-foreground"
          />
        )}
        <span className="relative min-w-0 flex-1 truncate">{title}</span>
        {event.series && <RepeatGlyph className="relative" />}
        {continuesAfter && (
          <IconChevronRight
            aria-hidden
            className="relative size-3 shrink-0 text-muted-foreground"
          />
        )}
      </button>
    </div>
  )
})
