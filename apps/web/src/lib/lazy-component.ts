import { createElement, lazy, useState, type ComponentType } from "react"

/**
 * A component whose code loads on demand, for what only opens on a click or a
 * key (a sheet, a palette, a dialog). Unlike a bare `React.lazy`, once
 * `preload()` has finished it renders at once, with no Suspense round trip,
 * so a preloaded surface opens exactly as a bundled one does. Before that it
 * suspends like `lazy` (put it under a `<Suspense>`).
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
    // Chosen once per mounted instance: a swap later would remount it.
    const [Impl] = useState<ComponentType<P>>(() => loaded ?? Lazy)
    return createElement(Impl, props)
  }

  return {
    Component,
    preload: (): void => {
      fetchComponent().catch(() => undefined)
    },
  }
}
