/**
 * Pure layout for the calendar grids: no DOM, no React. Times are local;
 * `end` is always exclusive (an all-day event ends at the next local midnight).
 */

import { addDays, minutesOfDay, startOfDay } from "./dates"

export type TimedItem = { id: string; start: Date; end: Date }

const DAY_MINUTES = 24 * 60
const DAY_MS = 24 * 60 * 60 * 1000
const DEFAULT_MIN_MINUTES = 20

/**
 * All-day events and timed events of 24h or more live in the all-day strip
 * (like Google Calendar): a block spanning several days makes no sense in a
 * time column.
 */
export function isLaneItem(item: TimedItem & { allDay: boolean }): boolean {
  return item.allDay || item.end.getTime() - item.start.getTime() >= DAY_MS
}

/** Does the item touch [day, next day)? A zero-length item counts at its start. */
function intersectsDay(item: TimedItem, day: Date): boolean {
  const dayStart = startOfDay(day).getTime()
  const dayEnd = addDays(startOfDay(day), 1).getTime()
  const start = item.start.getTime()
  const end = item.end.getTime()

  if (end <= start) {
    return start >= dayStart && start < dayEnd
  }
  return start < dayEnd && end > dayStart
}

function compareIds(a: { id: string }, b: { id: string }): number {
  if (a.id < b.id) {
    return -1
  }
  return a.id > b.id ? 1 : 0
}

export type TimedPlacement<T extends TimedItem> = {
  item: T
  /** Minutes from the day's start, in [0, 1440]. */
  top: number
  /** Minutes, never under `minMinutes`, so a 5 min event stays tappable. */
  height: number
  column: number
  columns: number
  /** Columns the block covers: it grows right where nothing overlaps it. */
  span: number
  continuesBefore: boolean
  continuesAfter: boolean
  /** Narrow column: strictly side by side, never cascaded. */
  narrow: boolean
  /** The cluster was cut to `MAX_NARROW_COLUMNS`: a strip is kept for its "+N". */
  reserved: boolean
}

/** What a narrow cluster hides: its extent and how many events it cut. */
export type DayOverflow = {
  /** Minutes from the day's start. */
  top: number
  /** Minutes. */
  height: number
  count: number
}

export type DayLayout<T extends TimedItem> = {
  placements: TimedPlacement<T>[]
  overflow: DayOverflow[]
}

/** Side by side columns a narrow day column can hold and still read. */
const MAX_NARROW_COLUMNS = 2

/**
 * Places the items of one day in a time column. An event crossing midnight
 * yields a clipped segment on each day it touches. Overlaps follow Google
 * Calendar: transitively overlapping items form a cluster, each takes the
 * lowest free column, and a block widens across columns that hold nothing
 * overlapping it. Overlap is judged on the displayed height, so tiny events
 * get their own column instead of hiding under a neighbour.
 */
export function layoutTimedDay<T extends TimedItem>(
  items: T[],
  day: Date,
  options: { minMinutes?: number } = {}
): TimedPlacement<T>[] {
  return layoutDay(items, day, options).placements
}

/**
 * `layoutTimedDay`, plus the narrow mode for columns too thin to cascade: a
 * cluster is laid out strictly side by side, and one that needs more than
 * `MAX_NARROW_COLUMNS` columns keeps its first columns and reports the cut
 * events as an `overflow` (the view draws a "+N" for it).
 */
export function layoutDay<T extends TimedItem>(
  items: T[],
  day: Date,
  options: { minMinutes?: number; narrow?: boolean } = {}
): DayLayout<T> {
  const minMinutes = options.minMinutes ?? DEFAULT_MIN_MINUTES
  const narrow = options.narrow ?? false
  const dayStart = startOfDay(day)
  const nextDay = addDays(dayStart, 1)

  type Entry = {
    item: T
    top: number
    height: number
    bottom: number
    column: number
    continuesBefore: boolean
    continuesAfter: boolean
  }

  const entries: Entry[] = []
  for (const item of items) {
    if (!intersectsDay(item, day)) {
      continue
    }
    const continuesBefore = item.start.getTime() < dayStart.getTime()
    const continuesAfter = item.end.getTime() > nextDay.getTime()
    // Wall-clock minutes, so a 23h or 25h DST day still has a 1440 grid.
    const top = continuesBefore ? 0 : minutesOfDay(item.start)
    const end = continuesAfter ? DAY_MINUTES : minutesOfDay(item.end)
    // Ending exactly at midnight reads as 0, which means the bottom edge.
    const bottomEdge =
      !continuesAfter && item.end.getTime() === nextDay.getTime()
        ? DAY_MINUTES
        : end
    const height = Math.max(bottomEdge - top, minMinutes)
    entries.push({
      item,
      top,
      height,
      bottom: top + height,
      column: 0,
      continuesBefore,
      continuesAfter,
    })
  }

  entries.sort(
    (a, b) => a.top - b.top || b.height - a.height || compareIds(a.item, b.item)
  )

  const placements: TimedPlacement<T>[] = []
  const overflow: DayOverflow[] = []

  let cluster: Entry[] = []
  let clusterBottom = -1

  const flush = () => {
    if (cluster.length === 0) {
      return
    }
    const columnBottoms: number[] = []
    for (const entry of cluster) {
      let column = columnBottoms.findIndex((bottom) => bottom <= entry.top)
      if (column === -1) {
        column = columnBottoms.length
        columnBottoms.push(entry.bottom)
      } else {
        columnBottoms[column] = entry.bottom
      }
      entry.column = column
    }
    const total = columnBottoms.length
    const cut = narrow && total > MAX_NARROW_COLUMNS
    const columns = cut ? MAX_NARROW_COLUMNS : total

    if (cut) {
      overflow.push({
        top: Math.min(...cluster.map((entry) => entry.top)),
        height:
          Math.max(...cluster.map((entry) => entry.bottom)) -
          Math.min(...cluster.map((entry) => entry.top)),
        count: cluster.filter((entry) => entry.column >= columns).length,
      })
    }

    for (const entry of cluster) {
      if (entry.column >= columns) {
        continue
      }
      let span = 1
      for (let next = entry.column + 1; next < columns; next += 1) {
        const blocked = cluster.some(
          (other) =>
            other.column === next &&
            other.top < entry.bottom &&
            entry.top < other.bottom
        )
        if (blocked) {
          break
        }
        span += 1
      }
      placements.push({
        item: entry.item,
        top: entry.top,
        height: entry.height,
        column: entry.column,
        columns,
        span,
        continuesBefore: entry.continuesBefore,
        continuesAfter: entry.continuesAfter,
        narrow,
        reserved: cut,
      })
    }
    cluster = []
  }

  for (const entry of entries) {
    if (cluster.length > 0 && entry.top >= clusterBottom) {
      flush()
      clusterBottom = -1
    }
    cluster.push(entry)
    clusterBottom = Math.max(clusterBottom, entry.bottom)
  }
  flush()

  return { placements, overflow }
}

export type LanePlacement<T extends TimedItem> = {
  item: T
  startIndex: number
  /** Inclusive. */
  endIndex: number
  lane: number
  continuesBefore: boolean
  continuesAfter: boolean
}

/**
 * Packs all-day and multi-day bars across a row of consecutive days (a week
 * row, or a single day). Bars sort by first day, then longer first, so the
 * long ones get the top lanes; each takes the lowest lane that is free.
 */
export function layoutLanes<T extends TimedItem>(
  items: T[],
  days: Date[]
): LanePlacement<T>[] {
  const first = days[0]
  const last = days[days.length - 1]
  if (!first || !last) {
    return []
  }
  const rowStart = startOfDay(first).getTime()
  const rowEnd = addDays(startOfDay(last), 1).getTime()

  type Entry = {
    item: T
    startIndex: number
    endIndex: number
    lane: number
  }

  const entries: Entry[] = []
  for (const item of items) {
    let startIndex = -1
    let endIndex = -1
    days.forEach((day, index) => {
      if (intersectsDay(item, day)) {
        if (startIndex === -1) {
          startIndex = index
        }
        endIndex = index
      }
    })
    if (startIndex !== -1) {
      entries.push({ item, startIndex, endIndex, lane: 0 })
    }
  }

  entries.sort(
    (a, b) =>
      a.startIndex - b.startIndex ||
      b.endIndex - b.startIndex - (a.endIndex - a.startIndex) ||
      a.item.start.getTime() - b.item.start.getTime() ||
      compareIds(a.item, b.item)
  )

  // The last day index each lane is occupied up to.
  const laneEnds: number[] = []
  for (const entry of entries) {
    let lane = laneEnds.findIndex((end) => end < entry.startIndex)
    if (lane === -1) {
      lane = laneEnds.length
      laneEnds.push(entry.endIndex)
    } else {
      laneEnds[lane] = entry.endIndex
    }
    entry.lane = lane
  }

  return entries.map((entry) => ({
    item: entry.item,
    startIndex: entry.startIndex,
    endIndex: entry.endIndex,
    lane: entry.lane,
    continuesBefore: entry.item.start.getTime() < rowStart,
    continuesAfter: entry.item.end.getTime() > rowEnd,
  }))
}

/**
 * What a month cell lists: items touching the day, lane items first (they
 * read as bars), then by start time.
 */
export function itemsOnDay<T extends TimedItem & { allDay: boolean }>(
  items: T[],
  day: Date
): T[] {
  return items
    .filter((item) => intersectsDay(item, day))
    .toSorted(
      (a, b) =>
        Number(isLaneItem(b)) - Number(isLaneItem(a)) ||
        a.start.getTime() - b.start.getTime() ||
        compareIds(a, b)
    )
}
