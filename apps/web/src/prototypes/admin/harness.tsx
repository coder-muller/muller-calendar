/* oxlint-disable -- throwaway prototype: removed once a variant is chosen */
/* oxlint-disable jsx-a11y/prefer-tag-over-role -- prototype chrome: segmented controls as role=group */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
} from "react"

import { Toaster } from "@workspace/ui/components/sonner"
import { TooltipProvider } from "@workspace/ui/components/tooltip"

import {
  MenuPicker,
  ShortcutsPicker,
  type PickerProps,
} from "./activity/shared"
import { RANGE_KEYS, type DataSet, type RangeKey } from "./data"
import { AdminProto, type Tab } from "./page"

/**
 * The admin prototype harness. The picker (bottom) switches the activity
 * chart; the small controls (top right) switch the data, the theme, the
 * width (a real phone-sized frame, so the breakpoints apply), the stream's
 * state and two open questions. Everything lives in the URL, like the tab
 * and the period will in the app.
 */

type Variant = { name: string; Picker: ComponentType<PickerProps> }

/** The chart is chosen (Linha); what is compared now is the period picker. */
const VARIANTS: Variant[] = [
  { name: "Menu", Picker: MenuPicker },
  { name: "Atalhos + Mais", Picker: ShortcutsPicker },
]

type Theme = "light" | "dark"
type Width = "screen" | "phone"
type Live = "live" | "reconnecting"
type Kinds = "no" | "yes"

const search = () => new URLSearchParams(location.search)

function param<T extends string>(
  name: string,
  allowed: readonly T[],
  fallback: T
): T {
  const value = search().get(name)
  return allowed.find((option) => option === value) ?? fallback
}

function initialVariant() {
  const n = Number.parseInt(search().get("v") ?? "", 10)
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
      <span className="proto-controls-label">{label}</span>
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

function VariantNav({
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
    requestAnimationFrame(() =>
      requestAnimationFrame(() => nav.current?.setAttribute("data-ready", ""))
    )
  }, [])

  return (
    <nav
      ref={nav}
      className="proto-picker"
      aria-label="Variantes do seletor de período"
    >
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
          {i + 1}. {v.name}
        </button>
      ))}
      <span className="proto-picker-divider" aria-hidden="true" />
      <button
        type="button"
        className="proto-picker-item proto-picker-replay"
        aria-label="Recarregar (R)"
        onClick={onReplay}
      >
        ↻
      </button>
    </nav>
  )
}

/** Inside the phone frame: the page alone, driven by the frame's URL. */
function Embedded() {
  const [state] = useState(() => readState())
  const [tab, setTab] = useState(state.tab)
  const [range, setRange] = useState(state.range)
  useLayoutEffect(() => {
    document.documentElement.classList.toggle("dark", state.theme === "dark")
  }, [state.theme])
  useEffect(() => {
    setParams({ tab, range })
    window.parent.postMessage({ proto: "admin", tab, range }, location.origin)
  }, [tab, range])
  const { Picker } = VARIANTS[state.variant]
  return (
    <TooltipProvider delay={350}>
      <AdminProto
        set={state.set}
        tab={tab}
        onTab={setTab}
        range={range}
        onRange={setRange}
        live={state.live}
        showKinds={state.kinds === "yes"}
        Picker={Picker}
      />
      <Toaster theme={state.theme} position="top-center" />
    </TooltipProvider>
  )
}

function readState() {
  return {
    variant: initialVariant(),
    set: param<DataSet>("data", ["demo", "worst", "empty"], "demo"),
    theme: param<Theme>("theme", ["light", "dark"], "light"),
    width: param<Width>("width", ["screen", "phone"], "screen"),
    live: param<Live>("live", ["live", "reconnecting"], "live"),
    kinds: param<Kinds>("kinds", ["no", "yes"], "yes"),
    tab: param<Tab>("tab", ["accounts", "activity"], "activity"),
    range: param<RangeKey>("range", RANGE_KEYS, "7d"),
  }
}

export function App() {
  if (search().get("embed") === "1") return <Embedded />
  return <Harness />
}

function Harness() {
  const [initial] = useState(readState)
  const [current, setCurrent] = useState(initial.variant)
  const [mountKey, setMountKey] = useState(0)
  const [set, setSet] = useState(initial.set)
  const [theme, setTheme] = useState(initial.theme)
  const [width, setWidth] = useState(initial.width)
  const [live, setLive] = useState(initial.live)
  const [kinds, setKinds] = useState(initial.kinds)
  const [tab, setTab] = useState(initial.tab)
  const [range, setRange] = useState(initial.range)

  useLayoutEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark")
  }, [theme])

  const state = {
    v: String(current + 1),
    data: set,
    theme,
    width,
    live,
    kinds,
    tab,
    range,
  }
  useEffect(() => {
    setParams(state)
  })

  // The phone frame reports its tab and range, so switching back keeps them.
  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (event.origin !== location.origin || event.data?.proto !== "admin")
        return
      setTab(event.data.tab)
      setRange(event.data.range)
    }
    window.addEventListener("message", onMessage)
    return () => window.removeEventListener("message", onMessage)
  }, [])

  const select = (i: number) => {
    if (i < 0 || i >= VARIANTS.length) return
    setCurrent(i)
    setTab("activity")
    setMountKey((k) => k + 1)
  }
  const replay = () => setMountKey((k) => k + 1)

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target
      if (
        t instanceof HTMLElement &&
        (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)
      )
        return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (document.querySelector('[role="menu"], [role="dialog"]')) return
      const num = Number.parseInt(e.key, 10)
      if (num >= 1 && num <= VARIANTS.length) select(num - 1)
      else if (e.key === "r" || e.key === "R") replay()
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  })

  const { Picker } = VARIANTS[current]
  const frameSrc = `?${new URLSearchParams({ ...state, embed: "1" })}`

  return (
    <TooltipProvider delay={350}>
      {width === "phone" ? (
        <div className="proto-phone-stage">
          <iframe
            key={`${frameSrc}-${mountKey}`}
            title="Admin no celular"
            src={frameSrc}
            className="proto-phone"
          />
        </div>
      ) : (
        <AdminProto
          key={`${current}-${mountKey}-${set}`}
          set={set}
          tab={tab}
          onTab={setTab}
          range={range}
          onRange={setRange}
          live={live}
          showKinds={kinds === "yes"}
          Picker={Picker}
        />
      )}
      <div className="proto-controls">
        <Segmented
          label="Dados"
          options={[
            { value: "demo", label: "Demo" },
            { value: "worst", label: "Pior caso" },
            { value: "empty", label: "Vazio" },
          ]}
          value={set}
          onChange={setSet}
        />
        <Segmented
          label="Largura"
          options={[
            { value: "screen", label: "Tela" },
            { value: "phone", label: "Celular" },
          ]}
          value={width}
          onChange={setWidth}
        />
        <Segmented
          label="Tema"
          options={[
            { value: "light", label: "Claro" },
            { value: "dark", label: "Escuro" },
          ]}
          value={theme}
          onChange={setTheme}
        />
        <Segmented
          label="SSE"
          options={[
            { value: "live", label: "Ao vivo" },
            { value: "reconnecting", label: "Caiu" },
          ]}
          value={live}
          onChange={setLive}
        />
        <Segmented
          label="Por tipo"
          options={[
            { value: "no", label: "Não" },
            { value: "yes", label: "Sim" },
          ]}
          value={kinds}
          onChange={setKinds}
        />
      </div>
      <VariantNav current={current} onSelect={select} onReplay={replay} />
      <Toaster theme={theme} position="bottom-right" />
    </TooltipProvider>
  )
}
