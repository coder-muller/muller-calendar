import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
} from "react"
import { LazyMotion, domAnimation } from "motion/react"

import { AppProviders } from "@/components/providers/app-providers"

import { PhoneFrameProvider, type SceneProps } from "./scene"
import { VariantA } from "./variant-a"
import { VariantB } from "./variant-b"
import { VariantC } from "./variant-c"

export type VariantId = "a" | "b" | "c"

type Variant = {
  id: VariantId
  name: string
  Component: ComponentType<SceneProps>
}

export const VARIANTS: Variant[] = [
  { id: "a", name: "Inline", Component: VariantA },
  { id: "b", name: "Diálogo focado", Component: VariantB },
  { id: "c", name: "Cartão de soltar", Component: VariantC },
]

/** The picker's look is harness chrome, not part of the design: verbatim. */
const PICKER_CSS = `
.proto-picker {
  position: fixed;
  bottom: 24px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 2147483647;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 4px;
  border-radius: 999px;
  background: rgba(10, 10, 10, 0.82);
  -webkit-backdrop-filter: blur(12px) saturate(1.4);
  backdrop-filter: blur(12px) saturate(1.4);
  box-shadow:
    0 0 0 1px rgba(255, 255, 255, 0.08) inset,
    0 8px 24px rgba(0, 0, 0, 0.24),
    0 2px 6px rgba(0, 0, 0, 0.12);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  font-size: 13px;
  line-height: 1;
  -webkit-font-smoothing: antialiased;
  user-select: none;
  -webkit-user-select: none;
}
.proto-picker-highlight {
  position: absolute;
  top: 4px;
  left: 0;
  height: 28px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.12);
}
.proto-picker[data-ready] .proto-picker-highlight {
  transition:
    transform 250ms cubic-bezier(0.23, 1, 0.32, 1),
    width 250ms cubic-bezier(0.23, 1, 0.32, 1);
}
@media (prefers-reduced-motion: reduce) {
  .proto-picker[data-ready] .proto-picker-highlight { transition: none; }
}
.proto-picker-item {
  position: relative;
  display: flex;
  align-items: center;
  height: 28px;
  padding: 0 12px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: rgba(255, 255, 255, 0.55);
  font: inherit;
  cursor: pointer;
  transition:
    color 150ms ease-out,
    transform 160ms cubic-bezier(0.23, 1, 0.32, 1);
}
@media (hover: hover) and (pointer: fine) {
  .proto-picker-item:hover {
    color: rgba(255, 255, 255, 0.85);
  }
}
.proto-picker-item:active {
  transform: scale(0.97);
}
.proto-picker-item:focus-visible {
  outline: 2px solid rgba(255, 255, 255, 0.4);
  outline-offset: 2px;
}
.proto-picker-item[data-active] {
  color: #fff;
}
.proto-picker-divider {
  width: 1px;
  height: 16px;
  margin: 0 4px;
  background: rgba(255, 255, 255, 0.12);
}
.proto-picker-replay {
  padding: 0 10px;
  font-size: 14px;
}
.proto-picker[data-position="top"] {
  bottom: auto;
  top: 24px;
}
`

function Picker({
  current,
  onSelect,
  onReplay,
}: {
  current: number
  onSelect: (index: number) => void
  onReplay: () => void
}) {
  const nav = useRef<HTMLElement>(null)
  const highlight = useRef<HTMLSpanElement>(null)
  const items = useRef<(HTMLButtonElement | null)[]>([])

  function move() {
    const el = items.current[current]
    const bar = highlight.current
    if (!el || !bar) return
    bar.style.width = `${el.offsetWidth}px`
    bar.style.transform = `translateX(${el.offsetLeft}px)`
  }

  useLayoutEffect(move)

  useEffect(() => {
    window.addEventListener("resize", move)
    // The slide is enabled after first paint, so load does not animate.
    const frame = requestAnimationFrame(() =>
      requestAnimationFrame(() => nav.current?.setAttribute("data-ready", ""))
    )
    return () => {
      window.removeEventListener("resize", move)
      cancelAnimationFrame(frame)
    }
  })

  return (
    <nav ref={nav} className="proto-picker" aria-label="Variantes do protótipo">
      <span ref={highlight} className="proto-picker-highlight" aria-hidden />
      {VARIANTS.map((variant, index) => (
        <button
          key={variant.id}
          ref={(el) => {
            items.current[index] = el
          }}
          type="button"
          className="proto-picker-item"
          data-active={index === current ? "" : undefined}
          aria-current={index === current ? "true" : undefined}
          onClick={() => onSelect(index)}
        >
          {variant.name}
        </button>
      ))}
      <span className="proto-picker-divider" aria-hidden />
      <button
        type="button"
        className="proto-picker-item proto-picker-replay"
        aria-label="Recomeçar (R)"
        onClick={onReplay}
      >
        ↻
      </button>
    </nav>
  )
}

function Toggles({
  fail,
  phone,
  onFail,
  onPhone,
}: {
  fail: boolean
  phone: boolean
  onFail: (next: boolean) => void
  onPhone: (next: boolean) => void
}) {
  return (
    <nav className="proto-picker" data-position="top" aria-label="Opções">
      <button
        type="button"
        className="proto-picker-item"
        aria-pressed={fail}
        data-active={fail ? "" : undefined}
        onClick={() => onFail(!fail)}
      >
        Simular falha
      </button>
      <span className="proto-picker-divider" aria-hidden />
      <button
        type="button"
        className="proto-picker-item"
        aria-pressed={phone}
        data-active={phone ? "" : undefined}
        onClick={() => onPhone(!phone)}
      >
        Largura de celular
      </button>
    </nav>
  )
}

/**
 * Dev-only playground for the image editor directions: one at a time, full
 * size, inside a settings page. Keys 1-3 and the arrows switch, R restarts.
 */
export function ImageEditorPlayground({
  variant,
  fail,
  phone,
  onChange,
}: {
  variant: VariantId
  fail: boolean
  phone: boolean
  onChange: (next: { v?: VariantId; fail?: boolean; phone?: boolean }) => void
}) {
  const [generation, setGeneration] = useState(0)
  const current = Math.max(
    0,
    VARIANTS.findIndex((item) => item.id === variant)
  )
  const { Component } = VARIANTS[current]

  // The latest values, for one stable key listener.
  const state = useRef({ current, onChange })
  useEffect(() => {
    state.current = { current, onChange }
  })

  useEffect(() => {
    function select(index: number) {
      const next = VARIANTS[(index + VARIANTS.length) % VARIANTS.length]
      if (next) state.current.onChange({ v: next.id })
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (event.defaultPrevented) return
      const target = event.target
      if (
        target instanceof Element &&
        (target.closest("input, textarea, select, [contenteditable]") ||
          target.closest(
            "[role=dialog], [role=menu], [role=group], [role=slider]"
          ))
      ) {
        return
      }
      const number = Number.parseInt(event.key, 10)
      if (number >= 1 && number <= VARIANTS.length) select(number - 1)
      else if (event.key === "ArrowRight") select(state.current.current + 1)
      else if (event.key === "ArrowLeft") select(state.current.current - 1)
      else if (event.key === "r" || event.key === "R") {
        setGeneration((n) => n + 1)
      }
    }

    // A file dropped beside the targets must not navigate away from the page.
    function keepPage(event: DragEvent) {
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault()
    }

    document.addEventListener("keydown", onKeyDown)
    window.addEventListener("dragover", keepPage)
    window.addEventListener("drop", keepPage)
    return () => {
      document.removeEventListener("keydown", onKeyDown)
      window.removeEventListener("dragover", keepPage)
      window.removeEventListener("drop", keepPage)
    }
  }, [])

  const scene = (
    <Component key={`${variant}-${generation}`} simulateFailure={fail} />
  )

  return (
    <LazyMotion features={domAnimation} strict>
      <AppProviders>
        <style>{PICKER_CSS}</style>
        <main className="min-h-dvh bg-background px-4 pt-20 pb-32 text-foreground">
          {phone ? (
            <PhoneFrameProvider value>
              <div className="mx-auto w-[390px] max-w-full overflow-hidden rounded-[2.25rem] border bg-background p-4 shadow-lg ring-8 ring-muted">
                {scene}
              </div>
            </PhoneFrameProvider>
          ) : (
            <div className="mx-auto max-w-2xl">{scene}</div>
          )}
        </main>
        <Toggles
          fail={fail}
          phone={phone}
          onFail={(next) => onChange({ fail: next })}
          onPhone={(next) => onChange({ phone: next })}
        />
        <Picker
          current={current}
          onSelect={(index) => {
            const next = VARIANTS[index]
            if (next) onChange({ v: next.id })
          }}
          onReplay={() => setGeneration((n) => n + 1)}
        />
      </AppProviders>
    </LazyMotion>
  )
}
