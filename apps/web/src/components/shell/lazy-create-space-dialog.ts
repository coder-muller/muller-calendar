import { lazyComponent } from "@/lib/lazy-component"

/**
 * "Criar espaço" and its form (the logo editor and the image libraries it
 * brings are the bulk): a chunk of its own, loaded after first paint and on
 * intent (the switcher's hover, focus and opening).
 */
const dialog = lazyComponent(() =>
  import("@/components/shell/create-space-dialog").then(
    (module) => module.CreateSpaceDialog
  )
)

export const LazyCreateSpaceDialog = dialog.Component
export const preloadCreateSpaceDialog = dialog.preload
