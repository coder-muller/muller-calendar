import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { m, useReducedMotion } from "motion/react"

import { cn } from "@workspace/ui/lib/utils"

import {
  STEPS,
  Clock,
  play,
  sceneAt,
  type Scene,
} from "./templates-help-script"

function useDemo(active: boolean, reduced: boolean) {
  const [scene, setScene] = useState(() => sceneAt(reduced ? 3 : 0))
  const clock = useRef<Clock | null>(null)
  // Hover and focus pause on their own: leaving one must not undo the other.
  const hovered = useRef(false)
  const focused = useRef(false)

  const patch = useCallback(
    (change: Partial<Scene>) =>
      setScene((current) => ({ ...current, ...change })),
    []
  )
  const start = useCallback(
    (from: number, delay: number) => {
      clock.current?.stop()
      const next = new Clock()
      if (hovered.current || focused.current || document.hidden) next.pause()
      clock.current = next
      void play(next, setScene, patch, from, delay)
    },
    [patch]
  )

  // A hidden tab would still run (throttled) timers and re-render for nobody.
  useEffect(() => {
    if (!active || reduced) return undefined
    const onVisibility = () => {
      if (document.hidden) clock.current?.pause()
      else if (!hovered.current && !focused.current) clock.current?.resume()
    }
    document.addEventListener("visibilitychange", onVisibility)
    return () => document.removeEventListener("visibilitychange", onVisibility)
  }, [active, reduced])

  // Runs only while the card is open; closing (or unmounting) drops every timer.
  useEffect(() => {
    if (!active || reduced) return undefined
    start(0, 600)
    return () => {
      clock.current?.stop()
      clock.current = null
    }
  }, [active, reduced, start])

  const go = useCallback(
    (step: number) => {
      if (reduced) setScene(sceneAt(step))
      else start(step, 0)
    },
    [reduced, start]
  )
  const pause = useCallback((source: "hover" | "focus", value: boolean) => {
    if (source === "hover") hovered.current = value
    else focused.current = value
    if (hovered.current || focused.current || document.hidden) {
      clock.current?.pause()
    } else clock.current?.resume()
  }, [])

  return { scene, go, pause }
}

const SPOT =
  "mx-px inline-block rounded-[5px] border border-dashed px-1.5 leading-[18px] transition-[background-color,border-color,color,box-shadow] duration-180 ease-out-strong motion-reduce:transition-none"

function Spot({
  mode,
  name,
  value,
  link,
  typing,
}: {
  mode: "chip" | "field" | "filled"
  name: string
  value?: string
  link?: boolean
  typing?: boolean
}) {
  const text = mode === "chip" ? `{${name}}` : value || name
  return (
    <span
      className={cn(
        SPOT,
        mode === "chip" && "border-foreground/30 text-muted-foreground",
        mode === "field" &&
          "border-transparent bg-foreground/[0.07] text-foreground ring-1 ring-foreground/15 ring-inset",
        mode === "filled" &&
          "border-transparent bg-foreground/[0.07] text-foreground/80",
        mode === "field" && !value && "text-muted-foreground",
        link && "ring-1 ring-foreground/60 ring-inset"
      )}
    >
      {text}
      {typing ? (
        <span className="ml-px inline-block h-3.5 w-px bg-foreground align-[-2px]" />
      ) : null}
    </span>
  )
}

/** A line of the description; it grows in, and shrinks away, by height. */
function Row({
  state = "open",
  children,
}: {
  state?: "open" | "shut" | "gone"
  children: ReactNode
}) {
  return (
    <div
      className={cn(
        "grid transition-[grid-template-rows] duration-160 ease-out-strong motion-reduce:transition-none",
        state === "open" ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
        state === "gone" && "duration-300"
      )}
    >
      <div className="min-h-0 overflow-hidden">
        <div
          className={cn(
            "leading-[22px] whitespace-nowrap transition-[opacity,translate] duration-200 ease-out motion-reduce:transition-none",
            state === "gone" &&
              "translate-x-3 opacity-40 duration-300 ease-out-strong",
            state === "shut" && "opacity-0"
          )}
        >
          {children}
        </div>
      </div>
    </div>
  )
}

function Key({ on }: { on: boolean }) {
  return (
    <m.kbd
      initial={false}
      animate={
        on
          ? { opacity: 1, scale: [0.92, 1.08, 1] }
          : { opacity: 0, scale: 0.92 }
      }
      transition={{
        duration: on ? 0.32 : 0.12,
        ease: [0.23, 1, 0.32, 1],
      }}
      className="ml-2 inline-flex h-[18px] min-w-5 items-center justify-center rounded-[5px] border bg-muted/60 px-1 align-[1px] font-sans text-[10.5px] leading-none font-medium text-muted-foreground"
    >
      ↵
    </m.kbd>
  )
}

/**
 * A tiny event form that loops four beats: a field typed once and filled in
 * two places, Enter continuing a list, an empty line leaving. It runs only
 * while `active`, pauses under the pointer or focus, and shows the finished
 * state, still, for people who prefer less motion.
 */
export function TemplatesHelpDemo({ active }: { active: boolean }) {
  const reduced = useReducedMotion() ?? false
  const { scene, go, pause } = useDemo(active, reduced)
  const { client } = scene

  return (
    <div
      className="mx-auto flex w-full max-w-85 flex-col gap-1.5"
      onPointerEnter={() => pause("hover", true)}
      onPointerLeave={() => pause("hover", false)}
      onFocus={() => pause("focus", true)}
      onBlur={() => pause("focus", false)}
    >
      <div aria-hidden className="flex flex-col gap-1.5">
        <div className="h-44.5 overflow-hidden rounded-xl border bg-card">
          <div
            className={cn(
              "px-3.5 py-3 transition-opacity duration-160 ease-out motion-reduce:transition-none",
              scene.fade && "opacity-0"
            )}
          >
            <div
              className={cn(
                "text-[13px]",
                scene.instant && "[&_*]:transition-none!"
              )}
            >
              <p className="mb-2 border-b pb-2 font-display text-[15px] leading-6 font-semibold whitespace-nowrap">
                Audiência —{" "}
                <Spot
                  mode={client}
                  name="Cliente"
                  value={scene.typed}
                  link={scene.link}
                  typing={scene.typing}
                />
              </p>
              <Row>
                Levar documentos de{" "}
                <Spot
                  mode={client}
                  name="Cliente"
                  value={scene.typed}
                  link={scene.link}
                  typing={scene.typing}
                />
              </Row>
              <Row state={scene.gone ? "gone" : "open"}>
                Vara: <Spot mode={scene.vara} name="Vara" />
              </Row>
              <Row>Partes:</Row>
              <Row>
                -{" "}
                <Spot
                  mode={scene.party}
                  name="Parte"
                  value={scene.party === "filled" ? "Ana Souza" : undefined}
                />
                <Key on={scene.key} />
              </Row>
              <Row state={scene.second ? "open" : "shut"}>
                - <Spot mode="filled" name="João Lima" value="João Lima" />
              </Row>
            </div>
          </div>
        </div>
        <p className="h-4.5 text-center text-xs text-muted-foreground">
          <m.span
            key={scene.step}
            className="inline-block"
            initial={reduced ? false : { opacity: 0, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
          >
            {STEPS[scene.step]}
          </m.span>
        </p>
      </div>
      <div
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
        role="group"
        aria-label="Passos da demonstração"
        className="flex justify-center"
      >
        {STEPS.map((label, index) => (
          <button
            key={label}
            type="button"
            aria-label={`Passo ${index + 1}: ${label}`}
            aria-current={scene.step === index}
            onClick={() => go(index)}
            className="group/dot relative size-5 rounded-full outline-none pointer-coarse:size-8"
          >
            <span
              className={cn(
                "absolute top-1/2 left-1/2 size-1.5 -translate-1/2 rounded-full bg-foreground/25 transition-[background-color,scale] duration-160 ease-out-strong group-focus-visible/dot:ring-2 group-focus-visible/dot:ring-ring group-focus-visible/dot:ring-offset-2 group-focus-visible/dot:ring-offset-popover",
                scene.step === index && "scale-125 bg-foreground"
              )}
            />
          </button>
        ))}
      </div>
      <p className="sr-only">
        Exemplo: no modelo “Audiência — {"{Cliente}"}”, o campo é preenchido uma
        vez e aparece no título e na descrição. Um item de lista com Enter cria
        outro item, e uma linha com campo vazio fica fora do evento.
      </p>
    </div>
  )
}
