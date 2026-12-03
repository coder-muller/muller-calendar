import { useSyncExternalStore } from "react"

import { toDateKey } from "@/lib/calendar/dates"

const MINUTE = 60_000

/**
 * One shared clock for the whole grid: a single timeout aligned to the next
 * minute boundary, paused while the tab is hidden. Components subscribe with
 * `useSyncExternalStore`, so only the ones whose snapshot changed re-render
 * (the now line every minute, the header's "today" once a day).
 */
const listeners = new Set<() => void>()
let timer: ReturnType<typeof setTimeout> | undefined

function notify() {
  for (const listener of listeners) {
    listener()
  }
}

function schedule() {
  clearTimeout(timer)
  if (document.hidden || listeners.size === 0) {
    return
  }
  // A few ms past the boundary so `Date.now()` is surely in the new minute.
  timer = setTimeout(
    () => {
      notify()
      schedule()
    },
    MINUTE - (Date.now() % MINUTE) + 20
  )
}

function onVisibilityChange() {
  if (!document.hidden) {
    // Slept through some minutes: catch up right away.
    notify()
  }
  schedule()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  if (listeners.size === 1) {
    document.addEventListener("visibilitychange", onVisibilityChange)
  }
  schedule()

  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      clearTimeout(timer)
      document.removeEventListener("visibilitychange", onVisibilityChange)
    }
  }
}

const minuteSnapshot = () => Math.floor(Date.now() / MINUTE)
const daySnapshot = () => toDateKey(new Date())

/** The current minute as an epoch-minute number; changes once a minute. */
export function useMinute(): number {
  return useSyncExternalStore(subscribe, minuteSnapshot, () => 0)
}

/** Today's `YYYY-MM-DD`; changes only at midnight. */
export function useTodayKey(): string {
  return useSyncExternalStore(subscribe, daySnapshot, () => "")
}

export function minuteToDate(minute: number): Date {
  return new Date(minute * MINUTE)
}
