import { useDroppable } from "@dnd-kit/core"
import { Skeleton } from "@workspace/ui/components/skeleton"
import { cn } from "@workspace/ui/lib/utils"
import { memo, useMemo } from "react"

import {
  formatDayLong,
  formatMonthShort,
  isSameDay,
  isSameMonth,
  isWeekend,
  toDateKey,
} from "@/lib/calendar/dates"

import { DayMorePopover } from "./day-more-popover"
import { MonthEventCard } from "./month-event-card"
import { layoutWeek, visibleSlotsFor } from "./month-items"
import type { MonthItem } from "./month-items"

/** Height of the day-number zone and of one item row, in px. */
export const CELL_HEADER = 28
export const ITEM_ROW = 22
export const ITEM_GAP = 2
/** Room under the last row of a cell. */
export const CELL_PADDING = 4

const CELL_BASE =
  "absolute inset-0 transition-colors duration-150 ease-[var(--ease-out-strong)] outline-none select-none"
const CELL_IN_MONTH =
  "bg-[color-mix(in_oklch,var(--muted)_45%,var(--background))] hover:bg-[color-mix(in_oklch,var(--muted)_80%,var(--background))]"
const CELL_OUT_MONTH =
  "bg-[color-mix(in_oklch,var(--muted)_18%,var(--background))] hover:bg-[color-mix(in_oklch,var(--muted)_45%,var(--background))]"

/** Where the loading skeleton puts its bars: a fixed, calm pattern. */
function skeletonBars(weekIndex: number, dayIndex: number): number[] {
  const seed = (weekIndex * 5 + dayIndex * 3) % 7
  if (seed === 0 || seed === 4) {
    return []
  }
  return seed % 3 === 0 ? [88, 62] : [seed % 2 === 0 ? 74 : 56]
}

export const MonthWeekRow = memo(function MonthWeekRow({
  weekIndex,
  days,
  items,
  ghost,
  anchor,
  dimOutsideMonth,
  today,
  rowsFit,
  loading,
  activeEventId,
  canCreate,
  onOpenDay,
  onOpenEvent,
  onCreate,
  onCreateAllDay,
}: {
  weekIndex: number
  days: Date[]
  /** Items touching this week. */
  items: MonthItem[]
  /** The draft ghost, only for the weeks it touches. */
  ghost: MonthItem | null
  /** Any day of the month on screen, to dim the days outside it. */
  anchor: Date
  /** False when no month is on screen (a custom run of weeks). */
  dimOutsideMonth: boolean
  today: Date
  /** How many rows (items plus "+N mais") a cell has room for. */
  rowsFit: number
  loading: boolean
  activeEventId: string | null
  /** Whether any calendar takes events, read once by the grid, not per cell. */
  canCreate: boolean
  onOpenDay: (day: Date) => void
  onOpenEvent: (item: MonthItem, anchor: HTMLElement) => void
  /** "+ Novo evento" in the popover: a timed event at 09:00. */
  onCreate: (day: Date) => void
  /** A click on an empty part of a cell: an all-day event. */
  onCreateAllDay: (day: Date) => void
}) {
  const all = useMemo(() => (ghost ? [...items, ghost] : items), [items, ghost])
  const layout = useMemo(() => layoutWeek(all, days), [all, days])
  const visibleSlots = visibleSlotsFor(layout.slotCount, rowsFit)

  const visibleCounts = days.map(() => 0)
  const visible = layout.placed.filter((entry) => entry.slot < visibleSlots)
  for (const entry of visible) {
    for (let index = entry.startIndex; index <= entry.endIndex; index += 1) {
      visibleCounts[index] = (visibleCounts[index] ?? 0) + 1
    }
  }
  const hiddenCounts = days.map(
    (_, index) => (layout.totals[index] ?? 0) - (visibleCounts[index] ?? 0)
  )
  const hasMore = hiddenCounts.some((count) => count > 0)
  const rowCount = visibleSlots + (hasMore ? 1 : 0)

  return (
    <div className="relative min-h-[104px] flex-1 basis-0 bg-border">
      <div className="absolute inset-0 grid grid-cols-7 gap-px">
        {days.map((day) => (
          <DayCellSurface
            key={toDateKey(day)}
            day={day}
            inMonth={!dimOutsideMonth || isSameMonth(day, anchor)}
            canCreate={canCreate}
            onCreateAllDay={onCreateAllDay}
          />
        ))}
      </div>

      <div
        className="pointer-events-none absolute inset-0 grid grid-cols-7 content-start gap-x-px overflow-hidden"
        style={{
          gridTemplateRows: `${CELL_HEADER}px repeat(${Math.max(rowCount, 1)}, ${ITEM_ROW}px)`,
          rowGap: ITEM_GAP,
        }}
      >
        {days.map((day, index) => (
          <DayNumber
            key={toDateKey(day)}
            day={day}
            column={index + 1}
            inMonth={!dimOutsideMonth || isSameMonth(day, anchor)}
            isToday={isSameDay(day, today)}
            onOpenDay={onOpenDay}
          />
        ))}

        {loading
          ? days.flatMap((day, index) =>
              skeletonBars(weekIndex, index).map((width, bar) => (
                <Skeleton
                  key={`${toDateKey(day)}-${width}`}
                  className="mx-1 h-[18px] self-center rounded-md"
                  style={{
                    gridColumn: index + 1,
                    gridRow: bar + 2,
                    width: `${width}%`,
                  }}
                />
              ))
            )
          : null}

        {loading
          ? null
          : visible.map((entry) => (
              <MonthEventCard
                key={`${entry.item.id}-${entry.startIndex}`}
                item={entry.item}
                day={days[entry.startIndex] ?? days[0] ?? new Date()}
                bar={entry.kind === "bar"}
                continuesBefore={entry.continuesBefore}
                continuesAfter={entry.continuesAfter}
                active={
                  activeEventId !== null && entry.item.id === activeEventId
                }
                gridColumn={`${entry.startIndex + 1} / ${entry.endIndex + 2}`}
                gridRow={entry.slot + 2}
                onOpen={onOpenEvent}
              />
            ))}

        {loading
          ? null
          : days.map((day, index) => {
              const hidden = hiddenCounts[index] ?? 0
              if (hidden <= 0) {
                return null
              }
              return (
                <DayMorePopover
                  key={toDateKey(day)}
                  day={day}
                  items={all}
                  hidden={hidden}
                  canCreate={canCreate}
                  style={{ gridColumn: index + 1, gridRow: visibleSlots + 2 }}
                  onOpenEvent={onOpenEvent}
                  onCreate={onCreate}
                />
              )
            })}
      </div>
    </div>
  )
})

/**
 * The background of one day: the click target for a new all-day event, and
 * the drop target for a dragged event. The highlight springs in (a hair of
 * overshoot) instead of toggling.
 */
const DayCellSurface = memo(function DayCellSurface({
  day,
  inMonth,
  canCreate,
  onCreateAllDay,
}: {
  day: Date
  inMonth: boolean
  canCreate: boolean
  onCreateAllDay: (day: Date) => void
}) {
  const key = toDateKey(day)
  const data = useMemo(() => ({ day }), [day])
  const { setNodeRef, isOver } = useDroppable({
    id: `day:${key}`,
    data,
  })

  const cellClass = cn(
    CELL_BASE,
    inMonth ? CELL_IN_MONTH : CELL_OUT_MONTH,
    isWeekend(day) && "bg-hatch"
  )

  return (
    <div ref={setNodeRef} data-day={key} className="relative">
      {canCreate ? (
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Clique duas vezes para criar um evento em ${formatDayLong(day)}`}
          onDoubleClick={() => onCreateAllDay(day)}
          className={cellClass}
        />
      ) : (
        // Nothing to create here: a plain cell, not a button that does nothing.
        <div aria-hidden className={cellClass} />
      )}
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-0 bg-foreground/[0.06] ring-2 ring-foreground/25 transition-[opacity,scale] duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] ring-inset motion-reduce:scale-100 motion-reduce:transition-opacity",
          isOver ? "scale-100 opacity-100" : "scale-[0.94] opacity-0"
        )}
      />
    </div>
  )
})

const DayNumber = memo(function DayNumber({
  day,
  column,
  inMonth,
  isToday,
  onOpenDay,
}: {
  day: Date
  column: number
  inMonth: boolean
  isToday: boolean
  onOpenDay: (day: Date) => void
}) {
  const firstOfMonth = day.getDate() === 1

  return (
    <div
      className="flex min-w-0 items-start px-1 pt-[3px]"
      style={{ gridColumn: column, gridRow: 1 }}
    >
      <button
        type="button"
        onClick={() => onOpenDay(day)}
        aria-label={formatDayLong(day)}
        aria-current={isToday ? "date" : undefined}
        className={cn(
          "pointer-events-auto flex h-6 min-w-6 items-center justify-center gap-1 rounded-full px-1 font-mono text-xs leading-none tabular-nums transition-[background-color,color,scale] duration-150 ease-[var(--ease-out-strong)] outline-none select-none focus-visible:ring-2 focus-visible:ring-ring/60 active:scale-[0.94]",
          isToday
            ? "bg-primary font-medium text-primary-foreground hover:bg-primary/85"
            : inMonth
              ? "text-foreground hover:bg-foreground/[0.07]"
              : "text-muted-foreground/60 hover:bg-foreground/[0.07]"
        )}
      >
        {day.getDate()}
        {firstOfMonth ? (
          <span className="font-sans text-[10px] font-medium tracking-wide uppercase">
            {formatMonthShort(day)}
          </span>
        ) : null}
      </button>
    </div>
  )
})
