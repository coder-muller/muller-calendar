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

import { loadData, type DataSet, type ProtoData } from "./data"
import type { SheetSlots } from "./event-sheet"
import { ManagePage } from "./variants/manage"
import { startFirst } from "./variants/start-first"
import { strip } from "./variants/strip"
import { titleSearch } from "./variants/title-search"
import { Week } from "./week"

/**
 * The prototype harness: one variant at a time, full size, on the real
 * tokens. The picker (bottom) is fixed chrome; the small controls (top right)
 * switch the data set, the theme and the device. The URL keeps the choices.
 * `embed=1` (the phone preview's iframe) hides all of it.
 */

type Variant = {
  name: string
  /** What the variant plugs into the "Novo evento" sheet. */
  slots?: SheetSlots
  /** A variant that is its own screen instead of the week. */
  Page?: ComponentType<{ data: ProtoData }>
}

const VARIANTS: Variant[] = [
  { name: "Faixa", slots: strip },
  { name: "No título", slots: titleSearch },
  { name: "Antes", slots: startFirst },
  { name: "Gerenciar", Page: ManagePage },
]

type Theme = "light" | "dark"
type Device = "desktop" | "phone"

const DATA_OPTIONS: { value: DataSet; label: string }[] = [
  { value: "demo", label: "Demo" },
  { value: "worst", label: "Pior caso" },
  { value: "none", label: "Nenhum" },
  { value: "basic", label: "Básico" },
]
const THEME_OPTIONS: { value: Theme; label: string }[] = [
  { value: "light", label: "Claro" },
  { value: "dark", label: "Escuro" },
]
const DEVICE_OPTIONS: { value: Device; label: string }[] = [
  { value: "desktop", label: "Desktop" },
  { value: "phone", label: "Celular" },
]

const EMBED = new URLSearchParams(location.search).get("embed") === "1"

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
  return n >= 1 && n <= VARIANTS.length ? n - 1 : 1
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
    param<DataSet>("data", ["demo", "worst", "none", "basic"], "demo")
  )
  const [theme, setTheme] = useState<Theme>(() =>
    param<Theme>("theme", ["light", "dark"], "light")
  )
  const [device, setDevice] = useState<Device>(() =>
    EMBED ? "desktop" : param<Device>("device", ["desktop", "phone"], "desktop")
  )
  const data = useMemo(() => loadData(dataSet), [dataSet])

  useLayoutEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark")
  }, [theme])

  useEffect(() => {
    const values: Record<string, string> = {
      v: String(current + 1),
      data: dataSet,
      theme,
    }
    if (!EMBED) values.device = device
    setParams(values)
  }, [current, dataSet, theme, device])

  const select = (i: number) => {
    if (i < 0 || i >= VARIANTS.length) return
    setCurrent(i)
    setMountKey((k) => k + 1)
  }
  const replay = () => setMountKey((k) => k + 1)

  useEffect(() => {
    if (EMBED) return undefined
    function onKey(e: KeyboardEvent) {
      const t = e.target
      if (
        t instanceof HTMLElement &&
        (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)
      ) {
        return
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return
      // An open sheet or popover owns the keys.
      if (document.querySelector('[role="dialog"], [role="listbox"]')) return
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

  const variant = VARIANTS[current] ?? VARIANTS[0]
  const phone = !EMBED && device === "phone"

  const frameSrc = useMemo(() => {
    const url = new URL(location.href)
    url.search = ""
    url.searchParams.set("v", String(current + 1))
    url.searchParams.set("data", dataSet)
    url.searchParams.set("theme", theme)
    url.searchParams.set("embed", "1")
    return url.toString()
  }, [current, dataSet, theme])

  return (
    <TooltipProvider delay={350}>
      {phone ? (
        <div className="proto-device">
          {/* oxlint-disable-next-line react/iframe-missing-sandbox -- same-origin dev prototype: it must run the app's own scripts */}
          <iframe
            key={`${frameSrc}-${mountKey}`}
            src={frameSrc}
            title="Celular 390 × 844"
          />
        </div>
      ) : variant?.Page ? (
        <variant.Page key={`${current}-${mountKey}-${dataSet}`} data={data} />
      ) : (
        <Week
          key={`${current}-${mountKey}-${dataSet}`}
          data={data}
          {...variant?.slots}
        />
      )}
      {EMBED ? null : (
        <>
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
            <Segmented
              label="Dispositivo"
              options={DEVICE_OPTIONS}
              value={device}
              onChange={setDevice}
            />
          </div>
          <Picker current={current} onSelect={select} onReplay={replay} />
        </>
      )}
      {phone ? null : <Toaster theme={theme} position="bottom-right" />}
    </TooltipProvider>
  )
}
