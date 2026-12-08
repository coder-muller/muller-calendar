import {
  Component as ReactComponent,
  createElement,
  lazy,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentType,
  type LazyExoticComponent,
  type ReactNode,
} from "react"

import { isFirstScreenReady, onFirstScreenReady } from "@/lib/idle"

/** Errors of a failed code load, told apart from a render error of the part. */
const loadErrors = new WeakSet<object>()

/**
 * Stands between a lazy part and the route's error boundary: a code that
 * cannot be fetched (a flaky request, or the old hashed chunks gone after a
 * deploy) shows nothing and is tried again later, instead of taking the whole
 * page down. A real error of the part itself still goes up.
 */
class LoadBoundary extends ReactComponent<
  { children?: ReactNode },
  { error: unknown }
> {
  state: { error: unknown } = { error: null }

  static getDerivedStateFromError(error: unknown) {
    return { error: error ?? new Error("Unknown error") }
  }

  render() {
    const { error } = this.state
    if (error === null) return this.props.children
    if (typeof error === "object" && loadErrors.has(error)) return null
    throw error
  }
}

/**
 * For a surface that is always mounted, closed, in the bundled version (so its
 * first open runs its entrance transition). `isOpen` tells whether the props
 * ask for it open, `closed` returns the same props asking for it closed. With
 * it, an instance asked open before its code is here loads the code, mounts
 * the real component closed and opens it on the next frame, instead of
 * mounting it already open (which would skip the entrance).
 */
export type DeferOpen<P> = {
  deferOpen?: {
    isOpen: (props: P) => boolean
    closed: (props: P) => P
  }
}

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
 * show itself (`open` is true) or `preload()` was called (an intent: a key, a
 * hover, a click), which loads at once. Instances re-render when the code
 * arrives, when `preload()` is called and when the first screen is ready.
 *
 * A failed load never reaches the route: the instance shows nothing and the
 * next `preload()` (or the next instance) tries again.
 *
 * Call `preload()` after first paint (see `whenIdle`) and on intent (hover,
 * focus, the shortcut's key), so the code is there by the time it is used.
 */
export function lazyComponent<P extends object>(
  load: () => Promise<ComponentType<P>>,
  options: DeferOpen<P> = {}
) {
  const deferOpen = options.deferOpen
  let loaded: ComponentType<P> | null = null
  let pending: Promise<ComponentType<P>> | null = null
  // Someone asked for it (`preload()`): render it even before the first screen.
  let wanted = false

  // What instances re-render for: bumped when the code arrives and when it is
  // asked for. The first screen being ready is folded into the snapshot.
  let version = 0
  const listeners = new Set<() => void>()
  function bump() {
    version += 1
    for (const listener of listeners) listener()
  }
  function subscribe(listener: () => void) {
    listeners.add(listener)
    const stop = onFirstScreenReady(listener)
    return () => {
      listeners.delete(listener)
      stop()
    }
  }
  const getSnapshot = () => version * 2 + (isFirstScreenReady() ? 1 : 0)

  function fetchComponent() {
    pending ??= load().then(
      (component) => {
        loaded = component
        bump()
        return component
      },
      (error: unknown) => {
        // Offline for a moment: the next call tries again.
        pending = null
        const failure =
          typeof error === "object" && error !== null
            ? error
            : new Error(String(error))
        loadErrors.add(failure)
        throw failure
      }
    )
    return pending
  }

  // `lazy` keeps a rejected import for good, so a failed one is replaced by a
  // new one (and a new `generation`, which remounts its boundary).
  let generation = 0
  const failed = new WeakSet<object>()
  let Lazy = makeLazy()

  function makeLazy(): LazyExoticComponent<ComponentType<P>> {
    const created: LazyExoticComponent<ComponentType<P>> = lazy(() =>
      fetchComponent().then(
        (component) => ({ default: component }),
        (error: unknown) => {
          failed.add(created)
          if (Lazy === created) {
            Lazy = makeLazy()
            generation += 1
          }
          throw error
        }
      )
    )
    return created
  }

  function Component(props: P) {
    const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
    const ready = (snapshot & 1) === 1
    // `deferOpen` only: whether the instance has been shown at least one frame
    // closed since it was mounted (after that, `open` goes straight through).
    const [released, setReleased] = useState(false)
    const wantsOpen = deferOpen?.isOpen(props) ?? false
    // Asked open, or the first screen is done: fetch it (nothing is drawn
    // meanwhile, so it is never mounted open).
    const mustLoad = loaded === null && (wantsOpen || ready || wanted)
    const mounted = loaded !== null
    useEffect(() => {
      if (deferOpen === undefined || released) return undefined
      if (mustLoad) {
        fetchComponent().catch(() => undefined)
        return undefined
      }
      if (!mounted) return undefined
      if (!wantsOpen) {
        setReleased(true)
        return undefined
      }
      // Mounted closed in this commit: open on the next frame.
      const frame = requestAnimationFrame(() => setReleased(true))
      return () => cancelAnimationFrame(frame)
    }, [released, mustLoad, mounted, wantsOpen])
    // Chosen once per mounted instance: a swap later would remount it.
    const chosen = useRef<ComponentType<P> | null>(null)
    if (chosen.current !== null && failed.has(chosen.current)) {
      chosen.current = null
    }
    if (chosen.current === null) {
      if (deferOpen !== undefined) {
        // Never suspends: nothing is drawn until the code is here (a mount
        // in `open` would skip the entrance).
        if (loaded === null) return null
      } else {
        const requested = (props as { open?: unknown }).open === true
        if (loaded === null && !ready && !requested && !wanted) return null
      }
      chosen.current = loaded ?? Lazy
    }
    const shown =
      deferOpen !== undefined && !released && wantsOpen
        ? deferOpen.closed(props)
        : props
    const part = createElement(chosen.current, shown)
    return createElement(LoadBoundary, { key: generation }, part)
  }

  /** Starts loading; on intent it also lets the instances show themselves. */
  function startLoading(): Promise<ComponentType<P>> {
    if (!wanted || (loaded === null && pending === null)) {
      wanted = true
      bump()
    }
    return fetchComponent()
  }

  return {
    Component,
    preload: (): void => {
      startLoading().catch(() => undefined)
    },
    /** Like `preload()`, for who must know: rejects when the code cannot load. */
    load: (): Promise<void> => startLoading().then(() => undefined),
    /** Whether the code is in memory (the next render is synchronous). */
    isLoaded: (): boolean => loaded !== null,
    /** For tests: what `Component` re-renders on. */
    store: { subscribe, getSnapshot },
  }
}
