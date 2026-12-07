import type { CalendarColor } from "api/calendar-shared"

import {
  addDays,
  addMinutes,
  formatTime,
  formatTimeRange,
  isSameDay,
  startOfDay,
} from "@/lib/calendar/dates"
import { isLaneItem, itemsOnDay, layoutLanes } from "@/lib/calendar/layout"
import { primaryMeetingLink } from "@/lib/calendar/links"
import type { VisibleEvent } from "@/lib/calendar/types"

/** What the month grid draws: an event, or the ghost of the draft being created. */
export type MonthItem = {
  id: string
  title: string
  start: Date
  end: Date
  allDay: boolean
  color: CalendarColor
  calendarName: string
  isPrivate: boolean
  hasVideo: boolean
  /** An occurrence of a repeating event. */
  repeats: boolean
  /** The unsaved event the sheet is creating: drawn as a dashed ghost. */
  ghost: boolean
  /** Null for the ghost. */
  event: VisibleEvent | null
}

const GHOST_ID = "__draft__"

const itemCache = new WeakMap<VisibleEvent, MonthItem>()

/**
 * One item per event object: while a refetch keeps an event's identity, its
 * item (and so its memoized card and drag data) keeps its identity too.
 */
export function toMonthItem(event: VisibleEvent): MonthItem {
  const cached = itemCache.get(event)
  if (cached) {
    return cached
  }
  const item = buildMonthItem(event)
  itemCache.set(event, item)
  return item
}

function buildMonthItem(event: VisibleEvent): MonthItem {
  return {
    id: event.id,
    title: event.title.trim() || "(Sem título)",
    start: event.start,
    end: event.end,
    allDay: event.allDay,
    color: event.calendar.color,
    calendarName: event.calendar.name,
    isPrivate: event.calendar.visibility === "private",
    hasVideo: primaryMeetingLink(event.links) !== undefined,
    repeats: event.series !== null,
    ghost: false,
    event,
  }
}

/**
 * The draft as a ghost item, with a sane span while the form is half filled
 * (an end before the start, or an invalid date, must never break the grid).
 */
export function toGhostItem(
  draft: { start: Date; end: Date; allDay: boolean },
  color: CalendarColor
): MonthItem | null {
  const startMs = draft.start.getTime()
  if (Number.isNaN(startMs) || Number.isNaN(draft.end.getTime())) {
    return null
  }
  const validEnd = draft.end.getTime() > startMs
  const end = validEnd
    ? draft.end
    : draft.allDay
      ? addDays(startOfDay(draft.start), 1)
      : addMinutes(draft.start, 30)

  return {
    id: GHOST_ID,
    title: "Novo evento",
    start: draft.allDay ? startOfDay(draft.start) : draft.start,
    end,
    allDay: draft.allDay,
    color,
    calendarName: "",
    isPrivate: false,
    hasVideo: false,
    repeats: false,
    ghost: true,
    event: null,
  }
}

type PlacedItem = {
  item: MonthItem
  /** Row inside the cell, 0 = right under the day number. */
  slot: number
  startIndex: number
  /** Inclusive. */
  endIndex: number
  /** A bar spans cells; a chip is a compact single-day card. */
  kind: "bar" | "chip"
  continuesBefore: boolean
  continuesAfter: boolean
}

export type WeekLayout = {
  placed: PlacedItem[]
  /** How many slots the busiest day needs. */
  slotCount: number
  /** Items on each day of the row, visible or not. */
  totals: number[]
}

/**
 * Bars (all-day and multi-day) keep one slot across the days they span; the
 * single-day timed items of each day then fill the free slots in time order.
 */
export function layoutWeek(items: MonthItem[], days: Date[]): WeekLayout {
  const placed: PlacedItem[] = []
  const occupied = days.map(() => new Set<number>())
  const totals = days.map(() => 0)

  const laneItems = items.filter((item) => isLaneItem(item))
  for (const bar of layoutLanes(laneItems, days)) {
    placed.push({
      item: bar.item,
      slot: bar.lane,
      startIndex: bar.startIndex,
      endIndex: bar.endIndex,
      kind: "bar",
      continuesBefore: bar.continuesBefore,
      continuesAfter: bar.continuesAfter,
    })
    for (let index = bar.startIndex; index <= bar.endIndex; index += 1) {
      occupied[index]?.add(bar.lane)
      totals[index] = (totals[index] ?? 0) + 1
    }
  }

  const timedItems = items.filter((item) => !isLaneItem(item))
  days.forEach((day, index) => {
    const taken = occupied[index]
    if (!taken) {
      return
    }
    const dayStart = startOfDay(day).getTime()
    let slot = 0
    for (const item of itemsOnDay(timedItems, day)) {
      while (taken.has(slot)) {
        slot += 1
      }
      placed.push({
        item,
        slot,
        startIndex: index,
        endIndex: index,
        kind: "chip",
        continuesBefore: item.start.getTime() < dayStart,
        continuesAfter: false,
      })
      slot += 1
      totals[index] = (totals[index] ?? 0) + 1
    }
  })

  const slotCount = placed.reduce(
    (max, entry) => Math.max(max, entry.slot + 1),
    0
  )
  return { placed, slotCount, totals }
}

/** The most item rows a cell ever shows before "+N mais". */
const MAX_ITEM_ROWS = 4

/**
 * How many item slots a week row shows. `rowsFit` counts every row the cell
 * has room for. Everything shows when it fits in min(4, rowsFit); otherwise
 * one row is kept for "+N mais".
 */
export function visibleSlotsFor(slotCount: number, rowsFit: number): number {
  const limit = Math.min(MAX_ITEM_ROWS, Math.max(rowsFit, 1))
  if (slotCount <= limit) {
    return slotCount
  }
  return Math.min(MAX_ITEM_ROWS, Math.max(rowsFit - 1, 0))
}

/** Items touching `day`, bars first, then by start (what the popover and the agenda list). */
export function itemsForDay(items: MonthItem[], day: Date): MonthItem[] {
  return itemsOnDay(items, day)
}

/** "Dia todo", "09:00 – 10:00", "09:00 →", "→ 02:00" for one day of an item. */
export function formatItemTime(item: MonthItem, day: Date): string {
  if (item.allDay) {
    return "Dia todo"
  }
  const nextDay = addDays(startOfDay(day), 1)
  const startsToday = isSameDay(item.start, day)
  const endsToday = item.end.getTime() <= nextDay.getTime()

  if (startsToday && endsToday) {
    return formatTimeRange(item.start, item.end)
  }
  if (startsToday) {
    return `${formatTime(item.start)} →`
  }
  if (endsToday) {
    return `→ ${formatTime(item.end)}`
  }
  return "Dia todo"
}

/** The two lines of the phone agenda's time column. */
export function formatAgendaTimes(
  item: MonthItem,
  day: Date
): { top: string; bottom: string | null; allDay: boolean } {
  if (item.allDay) {
    return { top: "Dia todo", bottom: null, allDay: true }
  }
  const nextDay = addDays(startOfDay(day), 1)
  const startsToday = isSameDay(item.start, day)
  const endsToday = item.end.getTime() <= nextDay.getTime()

  if (!startsToday && !endsToday) {
    return { top: "Dia todo", bottom: null, allDay: true }
  }
  return {
    top: startsToday ? formatTime(item.start) : "Continua",
    bottom: endsToday ? formatTime(item.end) : null,
    allDay: false,
  }
}

/** A short title attribute: the full text of what the card truncates. */
export function itemTooltip(item: MonthItem, day: Date): string {
  return `${item.title} · ${formatItemTime(item, day)}`
}
