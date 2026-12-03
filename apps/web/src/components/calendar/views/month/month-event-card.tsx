import { IconLock, IconVideo } from "@tabler/icons-react"
import { cn } from "@workspace/ui/lib/utils"
import type { CSSProperties } from "react"

import { formatTime } from "@/lib/calendar/dates"
import { calendarColorStyle } from "@/lib/calendar/colors"

import { itemTooltip } from "./month-items"
import type { MonthItem } from "./month-items"

const CARD_BASE =
  "pointer-events-auto relative flex h-[22px] min-w-0 items-center rounded-md bg-card text-left text-xs leading-none text-foreground"

const CARD_INTERACTIVE =
  "shadow-[0_1px_2px_rgb(0_0_0/0.06)] transition-[translate,scale,box-shadow] duration-150 ease-[var(--ease-out-strong)] outline-none hover:-translate-y-px hover:shadow-[0_3px_8px_rgb(0_0_0/0.1)] active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-ring/60 dark:shadow-none dark:hover:shadow-[0_3px_8px_rgb(0_0_0/0.4)]"

/**
 * One event in a month cell. A bar (all-day or multi-day) carries a small
 * colour tick and may span cells with flattened ends; a chip (a timed event
 * on one day) is a dot, the title and the start time in mono.
 */
export function MonthEventCard({
  item,
  day,
  bar,
  continuesBefore,
  continuesAfter,
  active,
  style,
  onOpen,
}: {
  item: MonthItem
  /** The first day the card covers, for its tooltip. */
  day: Date
  bar: boolean
  continuesBefore: boolean
  continuesAfter: boolean
  active: boolean
  /** Grid placement. */
  style: CSSProperties
  onOpen: (item: MonthItem) => void
}) {
  const color = calendarColorStyle(item.color)
  const showTime = !bar && !continuesBefore

  const corners = cn(
    continuesBefore && "rounded-l-none",
    continuesAfter && "rounded-r-none"
  )
  const margins = cn(
    continuesBefore ? "-ml-px" : "ml-0.5",
    continuesAfter ? "-mr-px" : "mr-0.5"
  )

  if (item.ghost) {
    return (
      <div
        aria-hidden
        style={style}
        className={cn(
          "pointer-events-none relative flex h-[22px] min-w-0 animate-pop-in items-center gap-1.5 rounded-md border border-dashed border-foreground/30 px-1.5 text-xs leading-none text-foreground/70",
          color.soft,
          corners,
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
    <button
      type="button"
      title={itemTooltip(item, day)}
      onClick={() => onOpen(item)}
      style={style}
      className={cn(
        CARD_BASE,
        CARD_INTERACTIVE,
        active
          ? cn("ring-2", color.ring)
          : "ring-1 ring-foreground/[0.06] dark:ring-foreground/10",
        bar ? "gap-1.5 pr-1.5 pl-2.5" : "gap-1.5 px-1.5",
        corners,
        margins
      )}
    >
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
      {showTime ? (
        <span className="shrink-0 font-mono text-[10px] text-muted-foreground tabular-nums">
          {formatTime(item.start)}
        </span>
      ) : null}
    </button>
  )
}
