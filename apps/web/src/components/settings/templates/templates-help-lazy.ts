import { lazyComponent } from "@/lib/lazy-component"

/**
 * The help card (popover or drawer, the demo and its script) loads only once
 * somebody reaches for the icon: it is a chunk of its own, so the settings
 * page does not grow. Preloaded on hover and focus of the icon, and the card
 * opens only once the code is there, so it always plays its entrance.
 */
let ready = false
let moduleLoad: Promise<typeof import("./templates-help")> | null = null
function loadModule() {
  moduleLoad ??= import("./templates-help").then(
    (module) => {
      ready = true
      return module
    },
    (error: unknown) => {
      moduleLoad = null
      throw error
    }
  )
  return moduleLoad
}

const help = lazyComponent(() =>
  loadModule().then((module) => module.TemplatesHelp)
)

export const LazyTemplatesHelp = help.Component

export function preloadTemplatesHelp() {
  help.preload()
}

/** Runs `open` now when the code is loaded, else right after it arrives. */
export function whenTemplatesHelpReady(open: () => void) {
  preloadTemplatesHelp()
  if (ready) {
    open()
    return
  }
  loadModule().then(
    // Past the microtasks that hand the module to the lazy component.
    () => setTimeout(open, 0),
    () => undefined
  )
}
