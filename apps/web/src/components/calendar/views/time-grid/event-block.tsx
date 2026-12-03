import { memo, type CSSProperties } from "react"
import { IconLock, IconVideo } from "@tabler/icons-react"

import { cn } from "@workspace/ui/lib/utils"

import { calendarColorStyle } from "@/lib/calendar/colors"
import { formatTime, formatTimeRange } from "@/lib/calendar/dates"
import type { TimedPlacement } from "@/lib/calendar/layout"
import { primaryMeetingLink } from "@/lib/calendar/links"
import type { VisibleEvent } from "@/lib/calendar/types"

import { minutesToCss } from "./geometry"

/**
 * From this many side-by-side columns on, blocks stop sharing the width
 * equally and cascade like Google Calendar: each one is wider than its slot
 * and the later ones sit on top, so titles stay readable even with 6+
 * simultaneous events. `CASCADE_WIDTH` is the width of the last block, in
 * slots.
 */
const CASCADE_FROM = 3
const CASCADE_WIDTH = 2
/** Under this many minutes the block is one line: title and start time. */
const ONE_LINE_MINUTES = 35
const TWO_LINES_MINUTES = 55

function horizontalBox({
  column,
  columns,
  span,
}: TimedPlacement<VisibleEvent>) {
  if (columns < CASCADE_FROM) {
    return {
      cascade: false,
      left: `calc(${(column / columns) * 100}% + 1px)`,
      width: `calc(${(span / columns) * 100}% - 2px)`,
    }
  }
  const slot = 100 / (columns - 1 + CASCADE_WIDTH)
  return {
    cascade: true,
    left: `calc(${column * slot}% + 1px)`,
    width: `calc(${(span - 1 + CASCADE_WIDTH) * slot}% - 2px)`,
  }
}

export const EventBlock = memo(function EventBlock({
  placement,
  compact,
  active,
  dragging,
  onOpen,
}: {
  placement: TimedPlacement<VisibleEvent>
  /** Week view: narrow columns, so phones drop the time and the icons. */
  compact: boolean
  /** The event open in the sheet. */
  active: boolean
  /** Being moved or resized: this is the faint outline of where it was. */
  dragging: boolean
  onOpen: (event: VisibleEvent) => void
}) {
  const { item: event, top, height, columns } = placement
  const style = calendarColorStyle(event.calendar.color)
  const box = horizontalBox(placement)
  const isPrivate = event.calendar.visibility === "private"
  const hasMeeting = Boolean(primaryMeetingLink(event.links))
  const title = event.title.trim() || "Sem título"
  const oneLine = height < ONE_LINE_MINUTES
  const range = formatTimeRange(event.start, event.end)
  // Narrow cells (week on a phone, or crowded columns) read best title-only.
  const hideTime = compact && columns > 1

  return (
    <button
      type="button"
      data-event-id={event.id}
      data-active={active || undefined}
      aria-label={`${title}, ${formatTime(event.start)} a ${formatTime(event.end)}, ${event.calendar.name}`}
      onClick={() => onOpen(event)}
      className={cn(
        "group absolute z-(--z) flex flex-col overflow-hidden rounded-md border-l-[3px] bg-card px-1.5 text-left outline-none select-none",
        "transition-[transform,box-shadow,opacity] duration-150 ease-[var(--ease-out-strong)]",
        "hover:z-20 hover:shadow-md focus-visible:z-20 focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.98] data-active:z-20",
        oneLine ? "justify-center py-0" : "py-1",
        compact && "max-md:px-1",
        style.accent,
        placement.continuesBefore && "rounded-t-none",
        placement.continuesAfter && "rounded-b-none",
        active
          ? cn("shadow-md ring-2", style.ring)
          : box.cascade && "ring-1 ring-card",
        dragging && "opacity-35"
      )}
      style={
        {
          "--z": placement.column + 1,
          top: `calc(${minutesToCss(top)} + 1px)`,
          height: `calc(${minutesToCss(height)} - 2px)`,
          left: box.left,
          width: box.width,
        } as CSSProperties
      }
    >
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-0 rounded-[inherit]",
          style.soft
        )}
      />
      <span
        className={cn(
          "relative flex min-w-0 items-center gap-1 text-xs leading-tight font-semibold",
          compact && "max-md:text-[11px]"
        )}
      >
        <span
          className={cn(
            "min-w-0 flex-1",
            height >= TWO_LINES_MINUTES && !oneLine
              ? "line-clamp-2 break-words"
              : "truncate"
          )}
        >
          {title}
        </span>
        {oneLine && !hideTime && (
          <span className="shrink-0 font-mono text-[11px] font-normal text-muted-foreground tabular-nums">
            {formatTime(event.start)}
          </span>
        )}
        {!oneLine && (isPrivate || hasMeeting) && (
          <span
            className={cn(
              "flex shrink-0 items-center gap-0.5 text-muted-foreground",
              compact && "max-md:hidden"
            )}
          >
            {isPrivate && <IconLock aria-label="Privado" className="size-3" />}
            {hasMeeting && (
              <IconVideo aria-label="Videochamada" className="size-3" />
            )}
          </span>
        )}
      </span>
      {!oneLine && !hideTime && (
        <span className="relative truncate font-mono text-[11px] leading-tight text-muted-foreground tabular-nums">
          {range}
        </span>
      )}
      {event.canEdit && !placement.continuesAfter && (
        <span
          data-resize
          aria-hidden
          className="absolute inset-x-0 bottom-0 hidden h-1.5 cursor-ns-resize items-end justify-center pointer-fine:flex"
        >
          <span className="mb-px h-0.5 w-5 rounded-full bg-foreground/30 opacity-0 transition-opacity duration-150 group-hover:opacity-100" />
        </span>
      )}
    </button>
  )
})
