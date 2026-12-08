import { hashKey, type QueryKey } from "@tanstack/react-query"

import type { CalendarEvent } from "@/lib/calendar/types"

/** What an optimistic edit changed, to undo exactly that and nothing else. */
export type EventUndo = {
  /** The event as it was in each cached window that held it. */
  changed: { key: QueryKey; previous: CalendarEvent }[]
  /** Every removed event, where it was in its window. */
  removed: { key: QueryKey; index: number; event: CalendarEvent }[]
}

/** `undefined` leaves the event alone, `null` removes it. */
export type Transform = (
  event: CalendarEvent
) => CalendarEvent | null | undefined

/** What an event goes back to in one window on rollback; `undefined` = its own copy. */
export type RestoreFor = (
  key: QueryKey,
  event: CalendarEvent
) => CalendarEvent | undefined

/**
 * The pre-preview copy of an event in each window the preview touched. A
 * window can hold a different (newer or older) copy than its neighbours, so
 * rollback must not write one copy everywhere.
 */
const previewSnapshots = new WeakMap<
  CalendarEvent,
  Map<string, CalendarEvent>
>()

export function rememberPreview(
  original: CalendarEvent,
  held: { key: QueryKey; previous: CalendarEvent }[]
) {
  previewSnapshots.set(
    original,
    new Map(held.map(({ key, previous }) => [hashKey(key), previous]))
  )
}

/**
 * Where an update rolls `rollbackTo` (the event as it was before a preview)
 * back to: the window's own pre-preview copy. Without a recorded preview,
 * `rollbackTo` itself.
 */
export function restoreFromPreview(
  rollbackTo: CalendarEvent | undefined
): RestoreFor | undefined {
  if (!rollbackTo) return undefined
  const snapshots = previewSnapshots.get(rollbackTo)
  return (key, event) => {
    if (event.id !== rollbackTo.id) return undefined
    if (!snapshots) return rollbackTo
    return snapshots.get(hashKey(key))
  }
}

/**
 * Applies `transform` to every window and records, per window, what to put
 * back. Pure: the caller writes `writes` into the cache.
 */
export function planEdit(
  windows: readonly (readonly [QueryKey, CalendarEvent[] | undefined])[],
  transform: Transform,
  restoreFor?: RestoreFor
): { writes: { key: QueryKey; events: CalendarEvent[] }[]; undo: EventUndo } {
  const undo: EventUndo = { changed: [], removed: [] }
  const writes: { key: QueryKey; events: CalendarEvent[] }[] = []
  for (const [key, events] of windows) {
    if (!events) continue
    const next: CalendarEvent[] = []
    let touched = false
    events.forEach((event, index) => {
      const result = transform(event)
      if (result === undefined) {
        next.push(event)
        return
      }
      touched = true
      if (result === null) {
        undo.removed.push({ key, index, event })
        return
      }
      undo.changed.push({ key, previous: restoreFor?.(key, event) ?? event })
      next.push(result)
    })
    if (touched) writes.push({ key, events: next })
  }
  return { writes, undo }
}

/** One window with `previous` put back over its edited copy. */
export function restoreChanged(
  events: CalendarEvent[] | undefined,
  previous: CalendarEvent
): CalendarEvent[] | undefined {
  return events?.map((event) => (event.id === previous.id ? previous : event))
}

/** One window with a removed event back where it was. */
export function reinsertRemoved(
  events: CalendarEvent[] | undefined,
  index: number,
  event: CalendarEvent
): CalendarEvent[] | undefined {
  if (!events || events.some((other) => other.id === event.id)) return events
  const next = [...events]
  next.splice(Math.min(index, next.length), 0, event)
  return next
}
