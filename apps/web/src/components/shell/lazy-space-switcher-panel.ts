import { lazyComponent } from "@/lib/lazy-component"

/** The switcher's popover content as a chunk of its own (see the panel). */
const panel = lazyComponent(() =>
  import("@/components/shell/space-switcher-panel").then(
    (module) => module.SpaceSwitcherPanel
  )
)

export const LazySpaceSwitcherPanel = panel.Component
export const preloadSpaceSwitcherPanel = panel.preload
