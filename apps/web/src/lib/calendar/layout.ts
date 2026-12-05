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
 * A block never lasts less than this in the grid (unless the caller asks for a
 * smaller `minMinutes`): it keeps short events tappable and is what overlap is
 * judged on, so a block never draws over its neighbour.
 */
const MIN_TAP_MINUTES = 15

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
  /** Minutes: `minMinutes` for a short event, unless the next block starts sooner. */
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
 * overlapping it. Overlap is judged on the times, with each block lasting at
 * least `MIN_TAP_MINUTES` (a zero-length item counts as that long), so a
 * 15 min event back-to-back with the next shares the full width, while a 5 min
 * one followed right away goes beside it. A short event is drawn at least
 * `minMinutes` tall to stay tappable, but stops where the next block under it
 * starts.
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
  const tapFloor = Math.min(MIN_TAP_MINUTES, minMinutes)
  const dayStart = startOfDay(day)
  const nextDay = addDays(dayStart, 1)

  type Entry = {
    item: T
    top: number
    /** Logical bottom (at least `tapFloor` tall), what overlap is judged on. */
    bottom: number
    /** Displayed height, set once every column is known. */
    height: number
    column: number
    columns: number
    span: number
    cluster: number
    hidden: boolean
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
    const real = Math.max(bottomEdge - top, 0)
    entries.push({
      item,
      top,
      // A zero-length item still collides with one starting at its minute.
      bottom: top + Math.max(real, tapFloor),
      height: Math.max(real, tapFloor),
      column: 0,
      columns: 1,
      span: 1,
      cluster: 0,
      hidden: false,
      continuesBefore,
      continuesAfter,
    })
  }

  entries.sort(
    (a, b) =>
      a.top - b.top ||
      b.bottom - b.top - (a.bottom - a.top) ||
      compareIds(a.item, b.item)
  )

  const clusters: Entry[][] = []
  let current: Entry[] | undefined
  let clusterBottom = -1
  for (const entry of entries) {
    if (!current || entry.top >= clusterBottom) {
      current = []
      clusters.push(current)
      clusterBottom = -1
    }
    current.push(entry)
    entry.cluster = clusters.length - 1
    clusterBottom = Math.max(clusterBottom, entry.bottom)
  }

  const cutClusters = new Set<number>()
  for (const cluster of clusters) {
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
      cutClusters.add(cluster[0]?.cluster ?? 0)
    }

    for (const entry of cluster) {
      entry.columns = columns
      entry.hidden = entry.column >= columns
      if (entry.hidden) {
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
      entry.span = span
    }
  }

  // Displayed height: at least `minMinutes`, but never over what comes next
  // under the block (same columns in its cluster, or any later cluster).
  for (const entry of entries) {
    if (entry.hidden) {
      continue
    }
    let cap = DAY_MINUTES - entry.top
    for (const other of entries) {
      if (other.hidden || other.top <= entry.top) {
        continue
      }
      const under =
        other.cluster > entry.cluster ||
        (other.cluster === entry.cluster &&
          other.column < entry.column + entry.span &&
          entry.column < other.column + other.span)
      if (under) {
        cap = Math.min(cap, other.top - entry.top)
      }
    }
    entry.height = Math.max(entry.bottom - entry.top, Math.min(minMinutes, cap))
  }

  const placements: TimedPlacement<T>[] = []
  const overflow: DayOverflow[] = []

  clusters.forEach((cluster, index) => {
    if (cutClusters.has(index)) {
      const top = Math.min(...cluster.map((entry) => entry.top))
      const bottom = Math.max(
        ...cluster.map((entry) => entry.top + entry.height)
      )
      overflow.push({
        top,
        height: bottom - top,
        count: cluster.filter((entry) => entry.hidden).length,
      })
    }
    for (const entry of cluster) {
      if (entry.hidden) {
        continue
      }
      placements.push({
        item: entry.item,
        top: entry.top,
        height: entry.height,
        column: entry.column,
        columns: entry.columns,
        span: entry.span,
        continuesBefore: entry.continuesBefore,
        continuesAfter: entry.continuesAfter,
        narrow,
        reserved: cutClusters.has(index),
      })
    }
  })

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
