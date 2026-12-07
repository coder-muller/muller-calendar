import { useDraggable } from "@dnd-kit/core"
import { IconLock, IconVideo } from "@tabler/icons-react"
import { cn } from "@workspace/ui/lib/utils"
import { memo, useMemo } from "react"
import type { CSSProperties } from "react"

import { calendarColorStyle } from "@/lib/calendar/colors"
import { formatTime, toDateKey } from "@/lib/calendar/dates"

import { RepeatGlyph } from "../repeat-glyph"
import { useEventKeys } from "../use-event-keys"
import { useMonthDrag } from "./month-drag"
import { itemTooltip } from "./month-items"
import type { MonthItem } from "./month-items"

const CARD_BASE =
  "pointer-events-auto relative flex h-[22px] min-w-0 items-center rounded-md bg-card text-left text-xs leading-none text-foreground"

const CARD_INTERACTIVE =
  "shadow-[0_1px_2px_rgb(0_0_0/0.06)] transition-[translate,scale,box-shadow,opacity] duration-150 ease-[var(--ease-out-strong)] outline-none hover:-translate-y-px hover:shadow-[0_3px_8px_rgb(0_0_0/0.1)] active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-ring/60 dark:shadow-none dark:hover:shadow-[0_3px_8px_rgb(0_0_0/0.4)]"

type CardShape = {
  item: MonthItem
  bar: boolean
  continuesBefore: boolean
  continuesAfter: boolean
}

function cornersOf({ continuesBefore, continuesAfter }: CardShape) {
  return cn(
    continuesBefore && "rounded-l-none",
    continuesAfter && "rounded-r-none"
  )
}

/** The inside of a card: tick or dot, title, icons, start time. */
const CardFace = memo(function CardFace({
  item,
  bar,
  continuesBefore,
}: Pick<CardShape, "item" | "bar" | "continuesBefore">) {
  const color = calendarColorStyle(item.color)
  const showTime = !bar && !continuesBefore

  return (
    <>
      {bar ? (
        <span
          aria-hidden
          className={cn(
            "absolute inset-y-[5px] left-1 w-[3px] rounded-full",
            color.dot
          )}
        />
      ) : (
        <span
          aria-hidden
          className={cn("size-1.5 shrink-0 rounded-full", color.dot)}
        />
      )}
      <span className="min-w-0 flex-1 truncate font-medium">{item.title}</span>
      {item.isPrivate ? (
        <IconLock
          aria-label="Calendário privado"
          className="size-3 shrink-0 text-muted-foreground"
        />
      ) : null}
      {item.hasVideo ? (
        <IconVideo
          aria-label="Com videochamada"
          className="size-3 shrink-0 text-muted-foreground"
        />
      ) : null}
      {item.repeats ? <RepeatGlyph /> : null}
      {showTime ? (
        <span className="shrink-0 font-mono text-[10px] text-muted-foreground tabular-nums">
          {formatTime(item.start)}
        </span>
      ) : null}
    </>
  )
})

/** The lifted copy under the finger: same face, deeper shadow, fills the overlay. */
const OverlayCard = memo(function OverlayCard(shape: CardShape) {
  const color = calendarColorStyle(shape.item.color)
  return (
    <div
      className={cn(
        CARD_BASE,
        "size-full cursor-grabbing gap-1.5 shadow-[0_16px_32px_-8px_rgb(0_0_0/0.32),0_4px_10px_rgb(0_0_0/0.12)] ring-2 dark:shadow-[0_16px_32px_-8px_rgb(0_0_0/0.7)]",
        color.ring,
        shape.bar ? "pr-1.5 pl-2.5" : "px-1.5",
        cornersOf(shape)
      )}
    >
      <CardFace
        item={shape.item}
        bar={shape.bar}
        continuesBefore={shape.continuesBefore}
      />
    </div>
  )
})

type MonthEventCardProps = {
  item: MonthItem
  /** The first day the card covers, for its tooltip. */
  day: Date
  bar: boolean
  continuesBefore: boolean
  continuesAfter: boolean
  active: boolean
  /** Grid placement: `gridColumn` as "start / end", `gridRow` as the row. */
  gridColumn: string
  gridRow: number
  onOpen: (item: MonthItem, anchor: HTMLElement) => void
}

/** The day only matters as a calendar day (its tooltip), not as an object. */
function sameCard(a: MonthEventCardProps, b: MonthEventCardProps): boolean {
  return (
    a.item === b.item &&
    a.day.getTime() === b.day.getTime() &&
    a.bar === b.bar &&
    a.continuesBefore === b.continuesBefore &&
    a.continuesAfter === b.continuesAfter &&
    a.active === b.active &&
    a.gridColumn === b.gridColumn &&
    a.gridRow === b.gridRow &&
    a.onOpen === b.onOpen
  )
}

/**
 * One event in a month cell. A bar (all-day or multi-day) carries a small
 * colour tick and may span cells with flattened ends; a chip (a timed event
 * on one day) is a dot, the title and the start time in mono. Editable events
 * can be dragged to another day.
 */
export const MonthEventCard = memo(function MonthEventCard({
  item,
  day,
  bar,
  continuesBefore,
  continuesAfter,
  active,
  gridColumn,
  gridRow,
  onOpen,
}: MonthEventCardProps) {
  const shape = useMemo(
    () => ({ item, bar, continuesBefore, continuesAfter }),
    [item, bar, continuesBefore, continuesAfter]
  )
  const style = useMemo<CSSProperties>(
    () => ({ gridColumn, gridRow }),
    [gridColumn, gridRow]
  )
  const margins = cn(
    continuesBefore ? "-ml-px" : "ml-0.5",
    continuesAfter ? "-mr-px" : "mr-0.5"
  )

  if (item.ghost) {
    const color = calendarColorStyle(item.color)
    return (
      <div
        aria-hidden
        style={style}
        className={cn(
          "pointer-events-none relative flex h-[22px] min-w-0 animate-pop-in items-center gap-1.5 rounded-md border border-dashed border-foreground/30 px-1.5 text-xs leading-none text-foreground/70",
          color.soft,
          cornersOf(shape),
          margins
        )}
      >
        <span className="min-w-0 flex-1 truncate">{item.title}</span>
        {!bar && !item.allDay ? (
          <span className="shrink-0 font-mono text-[10px] tabular-nums opacity-70">
            {formatTime(item.start)}
          </span>
        ) : null}
      </div>
    )
  }

  return (
    <DraggableCard
      shape={shape}
      day={day}
      active={active}
      style={style}
      margins={margins}
      onOpen={onOpen}
    />
  )
}, sameCard)

function DraggableCard({
  shape,
  day,
  active,
  style,
  margins,
  onOpen,
}: {
  shape: CardShape
  day: Date
  active: boolean
  style: CSSProperties
  margins: string
  onOpen: (item: MonthItem, anchor: HTMLElement) => void
}) {
  const { item, bar } = shape
  const color = calendarColorStyle(item.color)
  const { activeItemId, recentlyDragged } = useMonthDrag()
  const canDrag = item.event?.canEdit === true
  // Stable, so the draggable's data and the card face keep their identity
  // while dnd-kit re-renders every host on a drag (see `EventBlock`).
  const data = useMemo(
    () => ({ item, from: null, overlay: <OverlayCard {...shape} /> }),
    [item, shape]
  )

  // A bar split over several weeks has one segment per week: the id is per
  // segment, the dimming is per event.
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `${item.id}@${toDateKey(day)}`,
    disabled: !canDrag,
    data,
  })
  const placeholder = activeItemId === item.id
  // E and Delete join dnd-kit's key handler instead of replacing it.
  const onKeyDown = useEventKeys(
    item.event,
    canDrag ? listeners?.onKeyDown : undefined
  )

  return (
    <button
      ref={setNodeRef}
      // Read-only chips are plain buttons: no "draggable" role or hint.
      {...(canDrag ? attributes : undefined)}
      {...(canDrag ? listeners : undefined)}
      type="button"
      title={itemTooltip(item, day)}
      aria-haspopup="dialog"
      data-event-peek-anchor=""
      data-event-key={item.event?.id}
      data-drag={isDragging ? "" : undefined}
      onClick={(e) => {
        if (activeItemId !== null || recentlyDragged()) {
          return
        }
        onOpen(item, e.currentTarget)
      }}
      onKeyDown={onKeyDown}
      style={style}
      className={cn(
        CARD_BASE,
        CARD_INTERACTIVE,
        active
          ? cn("ring-2", color.ring)
          : "ring-1 ring-foreground/[0.06] dark:ring-foreground/10",
        bar ? "gap-1.5 pr-1.5 pl-2.5" : "gap-1.5 px-1.5",
        canDrag && "cursor-grab",
        // The source stays behind as a faint placeholder while it is carried.
        placeholder && "opacity-35 shadow-none hover:translate-y-0",
        cornersOf(shape),
        margins
      )}
    >
      <CardFace item={item} bar={bar} continuesBefore={shape.continuesBefore} />
    </button>
  )
}
