import { lazyComponent } from "@/lib/lazy-component"

/**
 * What the templates page shows only once a row or "Novo modelo" is opened:
 * the sheet, the editor (react-hook-form, zod, the field engine) and the
 * read-only peek. One chunk, preloaded after first paint and on intent, so
 * the first open finds it in memory and animates as a bundled one would.
 */
let ready = false
let moduleLoad: Promise<typeof import("./template-panel")> | null = null
function loadModule() {
  moduleLoad ??= import("./template-panel").then(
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

const shell = lazyComponent(() =>
  loadModule().then((module) => module.TemplateShell)
)
const editor = lazyComponent(() =>
  loadModule().then((module) => module.TemplateEditor)
)
const peek = lazyComponent(() =>
  loadModule().then((module) => module.TemplatePeek)
)

export const LazyTemplateShell = shell.Component
export const LazyTemplateEditor = editor.Component
export const LazyTemplatePeek = peek.Component

export function preloadTemplateParts() {
  shell.preload()
  editor.preload()
  peek.preload()
}

/**
 * Runs `open` now when the code is loaded, else once it arrives (after the
 * lazy components have recorded it), so the sheet never mounts open behind a
 * Suspense step and always plays its open animation.
 */
export function whenTemplatePartsReady(open: () => void) {
  preloadTemplateParts()
  if (ready) {
    open()
    return
  }
  loadModule().then(
    // Past the microtasks that hand the module to the lazy components.
    () => setTimeout(open, 0),
    () => open()
  )
}
