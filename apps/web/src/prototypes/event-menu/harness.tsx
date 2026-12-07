/* oxlint-disable jsx-a11y/prefer-tag-over-role -- prototype chrome: segmented controls as role=group */
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
} from "react"

import { Toaster } from "@workspace/ui/components/sonner"
import { TooltipProvider } from "@workspace/ui/components/tooltip"

import { loadData, type DataSet } from "./data"
import type { MenuProps } from "./model"
import { CompactMenu } from "./variants/compact"
import { HeaderMenu } from "./variants/header"
import { StripMenu } from "./variants/strip"
import { Week } from "./week"

/**
 * The prototype harness: one variant at a time, full size, on the real
 * tokens. The picker (bottom) is fixed chrome; the small controls (top right)
 * switch the data set and the theme. The URL keeps the choices.
 */

type Variant = { name: string; Menu: ComponentType<MenuProps> }

const VARIANTS: Variant[] = [
  { name: "Compacto", Menu: CompactMenu },
  { name: "Com cabeçalho", Menu: HeaderMenu },
  { name: "Faixa rápida", Menu: StripMenu },
]

type Theme = "light" | "dark"

const DATA_OPTIONS: { value: DataSet; label: string }[] = [
  { value: "demo", label: "Demo" },
  { value: "worst", label: "Pior caso" },
  { value: "restricted", label: "Restrito" },
]
const THEME_OPTIONS: { value: Theme; label: string }[] = [
  { value: "light", label: "Claro" },
  { value: "dark", label: "Escuro" },
]

function param<T extends string>(
  name: string,
  allowed: readonly T[],
  fallback: T
): T {
  const value = new URLSearchParams(location.search).get(name)
  return allowed.find((option) => option === value) ?? fallback
}

function initialVariant() {
  const n = Number.parseInt(
    new URLSearchParams(location.search).get("v") ?? "",
    10
  )
  return n >= 1 && n <= VARIANTS.length ? n - 1 : 0
}

function setParams(values: Record<string, string>) {
  const url = new URL(location.href)
  for (const [k, v] of Object.entries(values)) url.searchParams.set(k, v)
  history.replaceState(null, "", url)
}

function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[]
  value: T
  onChange: (v: T) => void
  label: string
}) {
  return (
    <div className="proto-controls-group" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          data-active={o.value === value || undefined}
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

function Picker({
  current,
  onSelect,
  onReplay,
}: {
  current: number
  onSelect: (i: number) => void
  onReplay: () => void
}) {
  const nav = useRef<HTMLElement>(null)
  const highlight = useRef<HTMLSpanElement>(null)
  const items = useRef<(HTMLButtonElement | null)[]>([])

  useLayoutEffect(() => {
    const move = () => {
      const el = items.current[current]
      if (!el || !highlight.current) return
      highlight.current.style.width = `${el.offsetWidth}px`
      highlight.current.style.transform = `translateX(${el.offsetLeft}px)`
    }
    move()
    window.addEventListener("resize", move)
    return () => window.removeEventListener("resize", move)
  }, [current])

  useEffect(() => {
    // Enable the slide only after first paint, so load doesn't animate.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => nav.current?.setAttribute("data-ready", ""))
    )
  }, [])

  return (
    <nav ref={nav} className="proto-picker" aria-label="Variantes do protótipo">
      <span
        ref={highlight}
        className="proto-picker-highlight"
        aria-hidden="true"
      />
      {VARIANTS.map((v, i) => (
        <button
          key={v.name}
          ref={(el) => {
            items.current[i] = el
          }}
          type="button"
          className="proto-picker-item"
          data-active={i === current || undefined}
          aria-current={i === current ? "true" : undefined}
          onClick={() => onSelect(i)}
        >
          {v.name}
        </button>
      ))}
      <span className="proto-picker-divider" aria-hidden="true" />
      <button
        type="button"
        className="proto-picker-item proto-picker-replay"
        aria-label="Reiniciar (R)"
        onClick={onReplay}
      >
        ↻
      </button>
    </nav>
  )
}

export function App() {
  const [current, setCurrent] = useState(initialVariant)
  const [mountKey, setMountKey] = useState(0)
  const [dataSet, setDataSet] = useState<DataSet>(() =>
    param<DataSet>("data", ["demo", "worst", "restricted"], "demo")
  )
  const [theme, setTheme] = useState<Theme>(() =>
    param<Theme>("theme", ["light", "dark"], "light")
  )
  const data = useMemo(() => loadData(dataSet), [dataSet])

  useLayoutEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark")
  }, [theme])

  useEffect(() => {
    setParams({ v: String(current + 1), data: dataSet, theme })
  }, [current, dataSet, theme])

  const select = (i: number) => {
    if (i < 0 || i >= VARIANTS.length) return
    setCurrent(i)
    setMountKey((k) => k + 1)
  }
  const replay = () => setMountKey((k) => k + 1)

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target
      if (
        t instanceof HTMLElement &&
        (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)
      ) {
        return
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return
      // An open menu owns the keys (E, D, H, the arrows).
      if (document.querySelector('[role="menu"]')) return
      const num = Number.parseInt(e.key, 10)
      if (num >= 1 && num <= VARIANTS.length) select(num - 1)
      else if (e.key === "ArrowRight") select((current + 1) % VARIANTS.length)
      else if (e.key === "ArrowLeft") {
        select((current - 1 + VARIANTS.length) % VARIANTS.length)
      } else if (e.key === "r" || e.key === "R") replay()
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  })

  const { Menu } = VARIANTS[current]

  return (
    <TooltipProvider delay={350}>
      <Week key={`${current}-${mountKey}-${dataSet}`} data={data} Menu={Menu} />
      <div className="proto-controls">
        <Segmented
          label="Dados"
          options={DATA_OPTIONS}
          value={dataSet}
          onChange={setDataSet}
        />
        <Segmented
          label="Tema"
          options={THEME_OPTIONS}
          value={theme}
          onChange={setTheme}
        />
      </div>
      <Picker current={current} onSelect={select} onReplay={replay} />
      <Toaster theme={theme} position="bottom-right" />
    </TooltipProvider>
  )
}
