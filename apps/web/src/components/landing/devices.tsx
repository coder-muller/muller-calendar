/*
 * The section shell for "No computador e no celular": the heading is static
 * and the stage (the month, the phone, their loop) loads on demand, so its
 * code stays out of the first-paint chunk. See devices-stage.tsx for the
 * entrance and the loop.
 */
import { useRef, useSyncExternalStore, type ComponentType } from "react"

import { usePrefetchNear } from "./use-prefetch-near"

/*
 * Not `lazyComponent`: the section must know whether the stage is there, to
 * reserve its height only until then, and the stage renders exactly the DOM
 * the section had before the split once it is.
 */
let stage: { Component: ComponentType } | null = null
let pending: Promise<void> | null = null
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Starts the fetch once; a failed one is tried again by the next call. */
export function preloadDevices() {
  pending ??= import("./devices-stage").then(
    (module) => {
      stage = { Component: module.default }
      for (const listener of listeners) listener()
    },
    () => {
      pending = null
    }
  )
}

function StageSlot() {
  const loaded = useSyncExternalStore(
    subscribe,
    () => stage,
    () => null
  )
  if (loaded) return <loaded.Component />
  /*
   * Reserves the stage's height until its code arrives: the month is five
   * fixed rows (48px on a phone, 86px from sm) under a 49px toolbar and a 28px
   * weekday row, plus the stage's bottom padding (382px and 588px, measured
   * in a browser).
   */
  return <div className="mt-12 h-[382px] sm:mt-16 sm:h-[588px]" />
}

export function Devices() {
  const section = useRef<HTMLElement>(null)
  usePrefetchNear(section, preloadDevices)

  return (
    <section
      ref={section}
      aria-labelledby="dispositivos-title"
      className="overflow-x-clip px-[max(1rem,env(safe-area-inset-left))] py-20 pr-[max(1rem,env(safe-area-inset-right))] sm:py-28"
    >
      <div className="mx-auto max-w-[1080px]">
        <header className="mx-auto flex max-w-[36rem] flex-col items-center gap-4 text-center">
          <h2
            id="dispositivos-title"
            className="font-display text-[clamp(2rem,4.6vw,3.25rem)] leading-[1.06] font-semibold tracking-[-0.025em] text-balance"
          >
            No computador e no celular.
          </h2>
          <p className="max-w-[30rem] text-base leading-relaxed text-pretty text-muted-foreground sm:text-[17px]">
            O que muda em um aparece no outro na hora, para toda a equipe.
          </p>
        </header>

        <StageSlot />
      </div>
    </section>
  )
}
