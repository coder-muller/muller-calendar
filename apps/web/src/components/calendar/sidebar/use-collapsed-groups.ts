import { useCallback, useSyncExternalStore } from "react"

export type CalendarGroupId = "shared" | "mine" | "holidays"

const STORAGE_KEY = "muller-calendar:sidebar-collapsed-groups"
const GROUPS: readonly CalendarGroupId[] = ["shared", "mine", "holidays"]

// The source of truth while the page lives: storage can throw (private mode,
// blocked data), and the two sidebars (panel and drawer) must agree anyway.
let collapsed: ReadonlySet<CalendarGroupId> | null = null
const listeners = new Set<() => void>()

function parse(raw: string | null): ReadonlySet<CalendarGroupId> {
  try {
    const value: unknown = raw ? JSON.parse(raw) : []
    if (!Array.isArray(value)) return new Set()
    return new Set(GROUPS.filter((group) => value.includes(group)))
  } catch {
    return new Set()
  }
}

function readStorage() {
  try {
    return parse(window.localStorage.getItem(STORAGE_KEY))
  } catch {
    return new Set<CalendarGroupId>()
  }
}

function emit() {
  for (const listener of listeners) listener()
}

// Another tab (or a cleared storage, key null) changed the choice.
function onStorage(event: StorageEvent) {
  if (event.key !== STORAGE_KEY && event.key !== null) return
  collapsed = readStorage()
  emit()
}

// One window listener for all subscribers: added with the first, removed
// with the last.
function subscribe(listener: () => void) {
  if (listeners.size === 0) window.addEventListener("storage", onStorage)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) window.removeEventListener("storage", onStorage)
  }
}

// Read once, synchronously, so the first paint is already right.
function getSnapshot() {
  collapsed ??= readStorage()
  return collapsed
}

const EMPTY: ReadonlySet<CalendarGroupId> = new Set()

function getServerSnapshot() {
  return EMPTY
}

/** Which sidebar groups are folded away; remembered across visits. */
export function useCollapsedGroups() {
  const current = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot
  )

  const isCollapsed = useCallback(
    (group: CalendarGroupId) => current.has(group),
    [current]
  )

  const toggle = useCallback((group: CalendarGroupId) => {
    const next = new Set(getSnapshot())
    if (!next.delete(group)) next.add(group)
    collapsed = next
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...next]))
    } catch {
      // Not persisted; it still holds until the page closes.
    }
    emit()
  }, [])

  return { isCollapsed, toggle }
}
