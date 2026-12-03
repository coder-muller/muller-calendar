import { useSyncExternalStore } from "react"

const QUERY = "(pointer: coarse)"

function subscribe(onChange: () => void) {
  const list = window.matchMedia(QUERY)
  list.addEventListener("change", onChange)
  return () => list.removeEventListener("change", onChange)
}

/**
 * Whether the primary pointer is a finger. Used only where the control itself
 * differs (a native time wheel vs a typeable list); styling uses media queries.
 */
export function useCoarsePointer() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => false
  )
}
