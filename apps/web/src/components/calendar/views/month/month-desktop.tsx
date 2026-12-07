import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react"

import { addDays, atMinutes, formatWeekdayShort } from "@/lib/calendar/dates"

import { useCanCreateEvent } from "../../event-sheet/use-can-create-event"
import { useEventSheet } from "../../event-sheet/event-sheet-provider"
import { useToday } from "@/components/calendar/use-calendar-nav"
import {
  CELL_HEADER,
  CELL_PADDING,
  ITEM_GAP,
  ITEM_ROW,
  MonthWeekRow,
} from "./month-week-row"
import { toGhostItem } from "./month-items"
import type { MonthItem } from "./month-items"

const WEEKDAY_HEADER = 32
const MIN_ROW = 104

/** Rows (items plus "+N mais") that fit in a cell of `rowHeight` px. */
function rowsThatFit(rowHeight: number): number {
  const room = rowHeight - CELL_HEADER - CELL_PADDING
  return Math.max(Math.floor((room + ITEM_GAP) / (ITEM_ROW + ITEM_GAP)), 1)
}

/**
 * Measures the scroller once (not every cell): the rows share its height
 * equally down to a minimum (fewer rows, taller rows), so one number says how many rows fit in a cell.
 */
function useRowsFit(weekCount: number) {
  const scrollerRef = useRef<HTMLDivElement>(null)
  const [rowsFit, setRowsFit] = useState(4)

  useLayoutEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) {
      return undefined
    }
    const measure = () => {
      const body = scroller.clientHeight - WEEKDAY_HEADER - (weekCount - 1)
      setRowsFit(rowsThatFit(Math.max(body / weekCount, MIN_ROW)))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(scroller)
    return () => observer.disconnect()
  }, [weekCount])

  return { scrollerRef, rowsFit }
}

export function MonthDesktop({
  days,
  anchor,
  dimOutsideMonth,
  items,
  loading,
  onOpenDay,
}: {
  days: Date[]
  anchor: Date
  dimOutsideMonth: boolean
  items: MonthItem[]
  loading: boolean
  onOpenDay: (day: Date) => void
}) {
  const sheet = useEventSheet()
  const today = useToday()
  const canCreate = useCanCreateEvent()
  const weekCount = Math.max(Math.ceil(days.length / 7), 1)
  const { scrollerRef, rowsFit } = useRowsFit(weekCount)
  const { openCreate, openPeek, draft, draftColor, activeEventId } = sheet

  const weeks = useMemo(
    () =>
      Array.from({ length: weekCount }, (_, week) =>
        days.slice(week * 7, week * 7 + 7)
      ),
    [days, weekCount]
  )

  // A week keeps its previous array while its items are the same objects, so
  // a change elsewhere in the window leaves its (memoized) row alone.
  const [previousWeekItems] = useState(() => new Map<number, MonthItem[]>())
  const weekItems = useMemo(() => {
    const next = weeks.map((week) => {
      const first = week[0]
      const last = week[6]
      if (!first || !last) {
        return []
      }
      const from = first.getTime()
      const to = addDays(last, 1).getTime()
      return items.filter(
        (item) =>
          item.start.getTime() < to &&
          (item.end.getTime() > from || item.start.getTime() >= from)
      )
    })
    const stable = next.map((list, index) => {
      const before = previousWeekItems.get(index)
      return before &&
        before.length === list.length &&
        before.every((item, position) => item === list[position])
        ? before
        : list
    })
    stable.forEach((list, index) => previousWeekItems.set(index, list))
    return stable
  }, [weeks, items, previousWeekItems])

  const ghost = useMemo(
    () => (draft && draftColor ? toGhostItem(draft, draftColor) : null),
    [draft, draftColor]
  )

  const handleOpenEvent = useCallback(
    (item: MonthItem, element: HTMLElement) => {
      if (item.event) {
        openPeek(item.event, element)
      }
    },
    [openPeek]
  )
  const handleCreateAllDay = useCallback(
    (day: Date) =>
      openCreate({ allDay: true, start: day, end: addDays(day, 1) }),
    [openCreate]
  )
  const handleCreate = useCallback(
    (day: Date) =>
      openCreate({
        allDay: false,
        start: atMinutes(day, 9 * 60),
        end: atMinutes(day, 10 * 60),
      }),
    [openCreate]
  )

  return (
    <div
      ref={scrollerRef}
      className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain"
    >
      <div
        className="sticky top-0 z-10 grid shrink-0 grid-cols-7 border-b bg-background"
        style={{ height: WEEKDAY_HEADER }}
      >
        {days.slice(0, 7).map((day) => (
          <div
            key={day.getDay()}
            className="flex items-center px-2.5 text-[11px] font-medium tracking-wide text-muted-foreground"
          >
            {formatWeekdayShort(day)}
          </div>
        ))}
      </div>

      <div data-month-grid className="flex flex-1 flex-col gap-px bg-border">
        {weeks.map((week, index) => {
          const first = week[0]
          const last = week[6]
          const touchesGhost =
            ghost !== null &&
            first !== undefined &&
            last !== undefined &&
            ghost.start.getTime() < addDays(last, 1).getTime() &&
            ghost.end.getTime() > first.getTime()

          return (
            <MonthWeekRow
              key={first?.getTime() ?? index}
              weekIndex={index}
              days={week}
              items={weekItems[index] ?? []}
              ghost={touchesGhost ? ghost : null}
              anchor={anchor}
              dimOutsideMonth={dimOutsideMonth}
              today={today}
              rowsFit={rowsFit}
              loading={loading}
              activeEventId={activeEventId}
              canCreate={canCreate}
              onOpenDay={onOpenDay}
              onOpenEvent={handleOpenEvent}
              onCreate={handleCreate}
              onCreateAllDay={handleCreateAllDay}
            />
          )
        })}
      </div>
    </div>
  )
}
