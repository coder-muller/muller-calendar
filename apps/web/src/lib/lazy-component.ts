import {
  createElement,
  lazy,
  useRef,
  useSyncExternalStore,
  type ComponentType,
} from "react"

import { isFirstScreenReady, onFirstScreenReady } from "@/lib/idle"

/**
 * A component whose code loads on demand, for what only opens on a click or a
 * key (a sheet, a palette, a dialog). Unlike a bare `React.lazy`, once
 * `preload()` has finished it renders at once, with no Suspense round trip,
 * so a preloaded surface opens exactly as a bundled one does. Before that it
 * suspends like `lazy` (put it under a `<Suspense>`).
 *
 * A mounted but unloaded instance does not fetch its code while the first
 * screen is still loading (a dialog or card rendered closed on every page
 * would otherwise compete with the screen's own chunks and data); it renders
 * nothing until `markFirstScreenReady()` (lib/idle), unless it is asked to
 * show itself (`open` is true), which loads at once.
 *
 * Call `preload()` after first paint (see `whenIdle`) and on intent (hover,
 * focus, the shortcut's key), so the code is there by the time it is used.
 */
export function lazyComponent<P extends object>(
  load: () => Promise<ComponentType<P>>
) {
  let loaded: ComponentType<P> | null = null
  let pending: Promise<ComponentType<P>> | null = null

  function fetchComponent() {
    pending ??= load().then(
      (component) => {
        loaded = component
        return component
      },
      (error: unknown) => {
        // Offline for a moment: the next call tries again.
        pending = null
        throw error
      }
    )
    return pending
  }

  const Lazy = lazy(() =>
    fetchComponent().then((component) => ({ default: component }))
  )

  function Component(props: P) {
    const ready = useSyncExternalStore(
      onFirstScreenReady,
      isFirstScreenReady,
      isFirstScreenReady
    )
    // Chosen once per mounted instance: a swap later would remount it.
    const chosen = useRef<ComponentType<P> | null>(null)
    if (chosen.current === null) {
      const requested = (props as { open?: unknown }).open === true
      if (loaded === null && !ready && !requested) return null
      chosen.current = loaded ?? Lazy
    }
    return createElement(chosen.current, props)
  }

  return {
    Component,
    preload: (): void => {
      fetchComponent().catch(() => undefined)
    },
  }
}
