import { m } from "motion/react"
import type { CalendarColor } from "api/calendar-shared"

import { cn } from "@workspace/ui/lib/utils"

import { calendarColorStyle } from "@/lib/calendar/colors"
import { formatDuration, formatTime } from "@/lib/calendar/dates"

import { MINUTES_PER_DAY } from "./geometry"
import { SLOT_SPRING, springOr } from "./springs"

/** Measured once when a drag starts; everything below is plain arithmetic. */
export type DragGeometry = {
  gridWidth: number
  gridHeight: number
  columns: number
  /** The dragged block's box inside a column, as fractions of the column. */
  box: { left: number; width: number }
  /** Height of the dragged block, in minutes. */
  minutes: number
  /** Columns of events side by side where the block started. */
  overlap: number
  color: CalendarColor
}

/** Pixel rectangle (inside the grid) of a block starting at `startMinutes`. */
export function slotRect(
  geometry: DragGeometry,
  dayIndex: number,
  startMinutes: number
) {
  const column = geometry.gridWidth / geometry.columns
  const perMinute = geometry.gridHeight / MINUTES_PER_DAY
  const minutes = Math.min(geometry.minutes, MINUTES_PER_DAY - startMinutes)
  return {
    x: column * (dayIndex + geometry.box.left) + 1,
    y: startMinutes * perMinute + 1,
    width: column * geometry.box.width - 2,
    height: minutes * perMinute - 2,
  }
}

/**
 * The dashed outline of the snapped slot a dragged card would land in. One
 * element for the whole drag: when the snap moves it, it springs there
 * (transform only), so crossing columns and 15 minute steps reads as one
 * object travelling, not a series of jumps.
 */
export function DropSlot({
  geometry,
  dayIndex,
  startMinutes,
  reduce,
}: {
  geometry: DragGeometry
  dayIndex: number
  startMinutes: number
  reduce: boolean
}) {
  const rect = slotRect(geometry, dayIndex, startMinutes)
  const style = calendarColorStyle(geometry.color)

  return (
    <m.div
      aria-hidden
      className={cn(
        "pointer-events-none absolute top-0 left-0 z-10 rounded-md border-2 border-dashed bg-foreground/[0.03]",
        style.accent
      )}
      style={{ width: rect.width, height: rect.height }}
      initial={{ x: rect.x, y: rect.y, opacity: 0 }}
      animate={{ x: rect.x, y: rect.y, opacity: 1 }}
      transition={springOr(reduce, SLOT_SPRING)}
    />
  )
}

/** "15:30 · 1 h 30 min" under the bottom edge that is being dragged. */
export function ResizeChip({
  geometry,
  dayIndex,
  startMinutes,
  end,
  minutes,
  reduce,
}: {
  geometry: DragGeometry
  dayIndex: number
  startMinutes: number
  end: Date
  /** Duration after the resize, in minutes. */
  minutes: number
  reduce: boolean
}) {
  const column = geometry.gridWidth / geometry.columns
  const perMinute = geometry.gridHeight / MINUTES_PER_DAY
  const bottom = (startMinutes + minutes) * perMinute
  // Near the bottom of the day the chip sits inside the block instead.
  const flipped = startMinutes + minutes > MINUTES_PER_DAY - 45
  const x = column * (dayIndex + geometry.box.left) + 1
  const y = flipped ? bottom - 28 : bottom + 4

  return (
    <m.span
      aria-hidden
      className="pointer-events-none absolute top-0 left-0 z-20 rounded-md bg-primary px-1.5 py-0.5 font-mono text-[11px] leading-4 whitespace-nowrap text-primary-foreground tabular-nums shadow-sm"
      initial={{ x, y, opacity: 0 }}
      animate={{ x, y, opacity: 1 }}
      transition={springOr(reduce, SLOT_SPRING)}
    >
      {formatTime(end)} · {formatDuration(minutes)}
    </m.span>
  )
}
