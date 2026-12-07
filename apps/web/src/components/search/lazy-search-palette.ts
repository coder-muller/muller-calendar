import { lazyComponent } from "@/lib/lazy-component"

/**
 * The ⌘K palette, its commands and its result list: a chunk of its own,
 * loaded after first paint and again on the shortcut's key or the button,
 * so the first open finds it in memory.
 */
const palette = lazyComponent(() =>
  import("@/components/search/search-palette").then(
    (module) => module.SearchPalette
  )
)

export const LazySearchPalette = palette.Component
export const preloadSearchPalette = palette.preload
