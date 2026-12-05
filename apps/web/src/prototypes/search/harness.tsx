import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType } from "react"

import { loadData, type DataSet, type ProtoData } from "./data"
import { PaletteVariant } from "./variants/palette"
import { InlineVariant, ListVariant, SideVariant } from "./variants/refined"

/**
 * The prototype harness: one variant at a time, full size, on the real
 * tokens. The picker (bottom) is fixed chrome from the prototype skill; the
 * small controls (top right) switch the data set, the screen and the theme.
 */

type Variant = { name: string; Component: ComponentType<{ data: ProtoData }> }

const VARIANTS: Variant[] = [
  { name: "Lista", Component: ListVariant },
  { name: "Prévia", Component: SideVariant },
  { name: "Na linha", Component: InlineVariant },
  { name: "Rodada 1", Component: PaletteVariant },
]

type Screen = "desktop" | "phone" | "side"
type Theme = "light" | "dark"

const DATA_OPTIONS: { value: DataSet; label: string }[] = [
  { value: "demo", label: "Demo" },
  { value: "worst", label: "Pior caso" },
  { value: "empty", label: "Vazio" },
]
const SCREEN_OPTIONS: { value: Screen; label: string }[] = [
  { value: "desktop", label: "Computador" },
  { value: "phone", label: "Celular" },
  { value: "side", label: "3 celulares" },
]
const THEME_OPTIONS: { value: Theme; label: string }[] = [
  { value: "light", label: "Claro" },
  { value: "dark", label: "Escuro" },
]

function param<T extends string>(name: string, allowed: readonly T[], fallback: T): T {
  const value = new URLSearchParams(location.search).get(name)
  return allowed.includes(value as T) ? (value as T) : fallback
}

function initialVariant() {
  const n = Number.parseInt(new URLSearchParams(location.search).get("v") ?? "", 10)
  return n >= 1 && n <= VARIANTS.length ? n - 1 : 0
}

function setParams(values: Record<string, string>) {
  const url = new URL(location.href)
  for (const [k, v] of Object.entries(values)) url.searchParams.set(k, v)
  history.replaceState(null, "", url)
}

function useTheme(theme: Theme) {
  useLayoutEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark")
  }, [theme])
}

/** Inside a phone frame: the variant alone, no chrome. */
function FrameOnly() {
  const index = initialVariant()
  const dataSet = param<DataSet>("data", ["demo", "worst", "empty"], "demo")
  useTheme(param<Theme>("theme", ["light", "dark"], "light"))
  const data = useMemo(() => loadData(dataSet), [dataSet])
  const { Component } = VARIANTS[index]!
  return <Component data={data} />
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
    <nav ref={nav} className="proto-picker" aria-label="Prototype variants">
      <span ref={highlight} className="proto-picker-highlight" aria-hidden="true" />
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
        aria-label="Replay animation (R)"
        onClick={onReplay}
      >
        ↻
      </button>
    </nav>
  )
}

function frameSrc(i: number, dataSet: DataSet, theme: Theme) {
  const url = new URL(location.href)
  url.search = ""
  url.searchParams.set("frame", "1")
  url.searchParams.set("v", String(i + 1))
  url.searchParams.set("data", dataSet)
  url.searchParams.set("theme", theme)
  return url.toString()
}

function Harness() {
  const [current, setCurrent] = useState(initialVariant)
  const [mountKey, setMountKey] = useState(0)
  const [dataSet, setDataSet] = useState<DataSet>(() =>
    param<DataSet>("data", ["demo", "worst", "empty"], "demo")
  )
  const [screen, setScreen] = useState<Screen>(() =>
    param<Screen>("screen", ["desktop", "phone", "side"], "desktop")
  )
  const [theme, setTheme] = useState<Theme>(() => param<Theme>("theme", ["light", "dark"], "light"))
  useTheme(theme)
  const data = useMemo(() => loadData(dataSet), [dataSet])

  useEffect(() => {
    setParams({ v: String(current + 1), data: dataSet, screen, theme })
  }, [current, dataSet, screen, theme])

  const select = (i: number) => {
    if (i < 0 || i >= VARIANTS.length) return
    setCurrent(i)
    setMountKey((k) => k + 1)
  }
  const replay = () => setMountKey((k) => k + 1)

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      // A variant's open dialog owns the arrows.
      if (document.querySelector('[role="dialog"], [role="listbox"]')) return
      const num = Number.parseInt(e.key, 10)
      if (num >= 1 && num <= VARIANTS.length) select(num - 1)
      else if (e.key === "ArrowRight") select((current + 1) % VARIANTS.length)
      else if (e.key === "ArrowLeft") select((current - 1 + VARIANTS.length) % VARIANTS.length)
      else if (e.key === "r" || e.key === "R") replay()
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  })

  const { Component } = VARIANTS[current]!
  const reload = `${mountKey}-${dataSet}-${theme}`

  return (
    <>
      {screen === "desktop" ? (
        <Component key={`${current}-${reload}`} data={data} />
      ) : (
        <div className="proto-stage-phones">
          {(screen === "side" ? VARIANTS.map((_, i) => i) : [current]).map((i) => (
            <div key={i} className="proto-phone" data-active={i === current || undefined}>
              <span className="proto-phone-label">{VARIANTS[i]!.name}</span>
              <iframe key={reload} title={VARIANTS[i]!.name} src={frameSrc(i, dataSet, theme)} />
            </div>
          ))}
        </div>
      )}
      <div className="proto-controls">
        <Segmented label="Dados" options={DATA_OPTIONS} value={dataSet} onChange={setDataSet} />
        <Segmented label="Tela" options={SCREEN_OPTIONS} value={screen} onChange={setScreen} />
        <Segmented label="Tema" options={THEME_OPTIONS} value={theme} onChange={setTheme} />
      </div>
      <Picker current={current} onSelect={select} onReplay={replay} />
    </>
  )
}

export function App() {
  return new URLSearchParams(location.search).get("frame") ? <FrameOnly /> : <Harness />
}
