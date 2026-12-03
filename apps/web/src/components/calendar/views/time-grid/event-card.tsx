import { IconLock, IconVideo } from "@tabler/icons-react"

import { cn } from "@workspace/ui/lib/utils"

import { calendarColorStyle } from "@/lib/calendar/colors"
import { formatTime, formatTimeRange } from "@/lib/calendar/dates"
import type { TimedPlacement } from "@/lib/calendar/layout"
import { primaryMeetingLink } from "@/lib/calendar/links"
import type { VisibleEvent } from "@/lib/calendar/types"

import { RepeatGlyph } from "../repeat-glyph"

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
/** The share of a narrow column kept free for a cut cluster's "+N". */
export const OVERFLOW_STRIP = 0.2

/** Where a block sits inside its day column, as fractions (0..1) of the column. */
export function placementBox({
  column,
  columns,
  span,
  narrow,
  reserved,
}: Pick<
  TimedPlacement<VisibleEvent>,
  "column" | "columns" | "span" | "narrow" | "reserved"
>) {
  if (narrow) {
    // Strictly side by side; a cut cluster leaves a strip for its "+N".
    const room = reserved ? 1 - OVERFLOW_STRIP : 1
    return {
      cascade: false,
      left: (column / columns) * room,
      width: (span / columns) * room,
    }
  }
  if (columns < CASCADE_FROM) {
    return {
      cascade: false,
      left: column / columns,
      width: span / columns,
    }
  }
  const slot = 1 / (columns - 1 + CASCADE_WIDTH)
  return {
    cascade: true,
    left: column * slot,
    width: (span - 1 + CASCADE_WIDTH) * slot,
  }
}

/**
 * What is written on an event card: the tint, the title, the time and the
 * icons. Shared by the block in the grid and the card lifted by a drag, so
 * the two never drift apart.
 */
export function EventCardBody({
  event,
  minutes,
  columns,
  compact,
  narrow,
}: {
  event: VisibleEvent
  /** Height of the card, in minutes of the day. */
  minutes: number
  columns: number
  /** Week view: narrow columns, so phones drop the time and the icons. */
  compact: boolean
  /** The column is too thin to cascade: titles never break mid-word. */
  narrow: boolean
}) {
  const style = calendarColorStyle(event.calendar.color)
  const isPrivate = event.calendar.visibility === "private"
  const hasMeeting = Boolean(primaryMeetingLink(event.links))
  const repeats = event.series !== null
  const title = event.title.trim() || "Sem título"
  const oneLine = minutes < ONE_LINE_MINUTES
  // Narrow cells (week on a phone, or crowded columns) read best title-only.
  const hideTime = (compact || narrow) && columns > 1

  return (
    <>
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
            minutes >= TWO_LINES_MINUTES && !oneLine
              ? // Hyphenate (pt-BR, from <html lang>) instead of cutting a
                // word anywhere: "Road-map", never "Roadma p".
                "line-clamp-2 hyphens-auto"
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
        {!oneLine && (isPrivate || hasMeeting || repeats) && (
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
            {repeats && <RepeatGlyph />}
          </span>
        )}
      </span>
      {!oneLine && !hideTime && (
        <span className="relative truncate font-mono text-[11px] leading-tight text-muted-foreground tabular-nums">
          {formatTimeRange(event.start, event.end)}
        </span>
      )}
    </>
  )
}

/** Shared by the block and the lifted card: spacing that depends on height. */
export function cardPadding(
  minutes: number,
  compact: boolean,
  narrow: boolean
) {
  return cn(
    minutes < ONE_LINE_MINUTES ? "justify-center py-0" : "py-1",
    compact && "max-md:px-1",
    narrow && "px-1"
  )
}
