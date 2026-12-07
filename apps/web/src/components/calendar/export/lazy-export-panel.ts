import { lazyComponent } from "@/lib/lazy-component"

/**
 * The export sheet and everything it draws, as a chunk of its own: only the
 * toolbar button, the "E" key and the phone drawer open it. Loaded after the
 * calendar is up, and again on each of those, so it is there when asked for.
 */
const panel = lazyComponent(() =>
  import("@/components/calendar/export/export-panel").then(
    (module) => module.ExportPanel
  )
)

export const LazyExportPanel = panel.Component
export const preloadExportPanel = panel.preload
