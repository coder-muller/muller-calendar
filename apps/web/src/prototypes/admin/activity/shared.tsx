/* oxlint-disable -- throwaway prototype: removed once a variant is chosen */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react"

import { cn } from "@workspace/ui/lib/utils"

import { SegmentedControl } from "@/components/calendar/toolbar/segmented-control"

import {
  makeActivity,
  PERIOD_KEYS,
  PERIODS,
  type Activity,
  type DataSet,
  type PeriodKey,
} from "../data"

/* ---- Numbers and dates ---- */

const NUMBER = new Intl.NumberFormat("pt-BR")
const COMPACT = new Intl.NumberFormat("pt-BR", {
  notation: "compact",
  maximumFractionDigits: 1,
})
const PERCENT = new Intl.NumberFormat("pt-BR", {
  style: "percent",
  maximumFractionDigits: 0,
  signDisplay: "exceptZero",
})
const WEEKDAY_DAY = new Intl.DateTimeFormat("pt-BR", {
  weekday: "short",
  day: "numeric",
  month: "short",
})
const DAY_MONTH = new Intl.DateTimeFormat("pt-BR", {
  day: "numeric",
  month: "short",
})

export const formatNumber = (value: number) => NUMBER.format(value)
export const formatCompact = (value: number) =>
  value < 10_000 ? NUMBER.format(value) : COMPACT.format(value)

export function interactionsLabel(count: number) {
  return count === 1 ? "1 interação" : `${formatNumber(count)} interações`
}

/** "ter., 9 de dez. · 14h–15h" for an hour, the day alone for a day. */
export function bucketLabel(start: number, period: PeriodKey) {
  const { bucketMs } = PERIODS[period]
  const date = new Date(start)
  const day = WEEKDAY_DAY.format(date)
  if (bucketMs >= 24 * 60 * 60 * 1000) return day
  const from = date.getHours()
  const to = new Date(start + bucketMs).getHours()
  return `${day} · ${from}h–${to === 0 ? 24 : to}h`
}

/** Short tick under the axis. */
export function tickLabel(start: number, period: PeriodKey) {
  const date = new Date(start)
  return period === "24h" ? `${date.getHours()}h` : DAY_MONTH.format(date)
}

/** Change against the previous span, or null when there is nothing to compare. */
export function deltaOf(current: number, previous: number) {
  if (previous === 0) return null
  return (current - previous) / previous
}

export function Delta({
  value,
  period,
  className,
}: {
  value: number | null
  period: PeriodKey
  className?: string
}) {
  if (value === null) return null
  const flat = Math.abs(value) < 0.005
  return (
    <span
      className={cn("text-xs text-muted-foreground", className)}
      title={`Comparado ${PERIODS[period].previous}`}
    >
      <span className="font-medium text-foreground tabular-nums">
        {flat ? "=" : value > 0 ? "↑" : "↓"} {PERCENT.format(Math.abs(value))}
      </span>{" "}
      <span className="max-sm:hidden">vs. anterior</span>
    </span>
  )
}

/* ---- The simulated feed: latency on a period change, ticks over "SSE" ---- */

export type Feed = {
  data: Activity | null
  /** A new period is loading; the old chart stays, dimmed. */
  stale: boolean
  /** Increments on every live frame, so a mark can react to it. */
  pulse: number
}

export function useSimulatedFeed(
  set: DataSet,
  period: PeriodKey,
  live: boolean
): Feed {
  const [data, setData] = useState<Activity | null>(null)
  const [stale, setStale] = useState(false)
  const [pulse, setPulse] = useState(0)
  const first = useRef(true)

  useEffect(() => {
    setStale(true)
    const timer = setTimeout(
      () => {
        setData(makeActivity(set, period))
        setStale(false)
        first.current = false
      },
      first.current ? 700 : 380
    )
    return () => clearTimeout(timer)
  }, [set, period])

  useEffect(() => {
    if (!live || set === "empty") return undefined
    let timer: ReturnType<typeof setTimeout>
    const tick = () => {
      const k = 1 + Math.floor(Math.random() * (set === "worst" ? 400 : 3))
      setData((current) => {
        if (!current) return current
        const buckets = current.buckets.slice()
        const last = buckets.at(-1)!
        buckets[buckets.length - 1] = { ...last, count: last.count + k }
        return {
          ...current,
          buckets,
          total: current.total + k,
          byKind: current.byKind.map((row, i) =>
            i === 0 ? { ...row, count: row.count + k } : row
          ),
        }
      })
      setPulse((p) => p + 1)
      timer = setTimeout(tick, 1400 + Math.random() * 2600)
    }
    timer = setTimeout(tick, 1800)
    return () => clearTimeout(timer)
  }, [live, set])

  return { data: stale && first.current ? null : data, stale, pulse }
}

/* ---- Toolbar: the period (URL-backed in the app) and the live state ---- */

export function PeriodControl({
  value,
  onChange,
}: {
  value: PeriodKey
  onChange: (value: PeriodKey) => void
}) {
  return (
    <SegmentedControl
      aria-label="Período"
      value={value}
      onChange={onChange}
      options={PERIOD_KEYS.map((key) => ({
        value: key,
        label: PERIODS[key].label,
        name: PERIODS[key].name,
      }))}
      className="h-9 max-sm:h-11 max-sm:w-full"
      itemClassName="px-3 text-[13px] tabular-nums"
    />
  )
}

/**
 * "Ao vivo": a still dot that sends out one ring on every frame the stream
 * delivers, so the dot moves only when something actually happened.
 */
export function LiveIndicator({
  state,
  pulse,
}: {
  state: "live" | "reconnecting"
  pulse: number
}) {
  return (
    <span
      className="inline-flex h-9 items-center gap-2 text-xs text-muted-foreground"
      role="status"
    >
      <span className="relative grid size-2 place-items-center" aria-hidden>
        <span
          className={cn(
            "size-2 rounded-full",
            state === "live" ? "bg-foreground" : "bg-muted-foreground/40"
          )}
        />
        {state === "live" && pulse > 0 ? (
          <span
            key={pulse}
            className="proto-live-ring absolute inset-0 rounded-full border border-foreground"
          />
        ) : null}
      </span>
      {state === "live" ? "Ao vivo" : "Reconectando…"}
    </span>
  )
}

export function Toolbar({
  period,
  onPeriod,
  live,
  pulse,
}: {
  period: PeriodKey
  onPeriod: (value: PeriodKey) => void
  live: "live" | "reconnecting"
  pulse: number
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <PeriodControl value={period} onChange={onPeriod} />
      <LiveIndicator state={live} pulse={pulse} />
    </div>
  )
}

/* ---- Chart helpers ---- */

/** The element's content width, kept current. */
export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.round(entry.contentRect.width))
    )
    observer.observe(el)
    setWidth(el.clientWidth)
    return () => observer.disconnect()
  }, [])
  return [ref, width] as const
}

/** Clean ticks for a max: 0, step, 2·step, … with 3 or 4 lines. */
export function niceTicks(max: number) {
  if (max <= 0) return { top: 4, ticks: [0, 2, 4] }
  const raw = max / 3
  const pow = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw)!
  const top = Math.ceil(max / step) * step
  const ticks: number[] = []
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(v)
  return { top, ticks }
}

/**
 * A pointer (mouse, pen or a finger dragging sideways) picks the nearest
 * bucket; the arrow keys walk them when the chart has focus. Vertical swipes
 * still scroll the page (`touch-action: pan-y`).
 */
export function useScrub(count: number, width: number) {
  const [index, setIndex] = useState<number | null>(null)
  const pick = (clientX: number, el: HTMLElement) => {
    const rect = el.getBoundingClientRect()
    const x = Math.min(Math.max(clientX - rect.left, 0), rect.width - 1)
    setIndex(Math.min(count - 1, Math.floor((x / Math.max(width, 1)) * count)))
  }
  return {
    index,
    setIndex,
    handlers: {
      onPointerMove: (e: React.PointerEvent<HTMLElement>) =>
        pick(e.clientX, e.currentTarget),
      onPointerDown: (e: React.PointerEvent<HTMLElement>) =>
        pick(e.clientX, e.currentTarget),
      onPointerLeave: (e: React.PointerEvent<HTMLElement>) => {
        if (e.pointerType === "mouse") setIndex(null)
      },
      onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
        if (e.pointerType !== "mouse") setIndex(null)
      },
      onPointerCancel: () => setIndex(null),
      onBlur: () => setIndex(null),
      onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          e.preventDefault()
          setIndex((i) => {
            const from = i ?? count - 1
            return Math.min(
              count - 1,
              Math.max(0, from + (e.key === "ArrowRight" ? 1 : -1))
            )
          })
        } else if (e.key === "Escape") setIndex(null)
      },
    },
  }
}

/** The readout above a mark: value first, then when. Clamped inside the chart. */
export function ChartTooltip({
  x,
  width,
  value,
  label,
  extra,
}: {
  x: number
  width: number
  value: ReactNode
  label: ReactNode
  extra?: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [own, setOwn] = useState(140)
  useLayoutEffect(() => {
    if (ref.current) setOwn(ref.current.offsetWidth)
  })
  const left = Math.min(Math.max(x - own / 2, 0), Math.max(width - own, 0))
  return (
    <div
      ref={ref}
      role="presentation"
      className="pointer-events-none absolute top-0 z-10 grid gap-0.5 rounded-lg border bg-popover px-2.5 py-1.5 whitespace-nowrap text-popover-foreground shadow-md"
      style={{ transform: `translate3d(${left}px, 0, 0)` }}
    >
      <span className="text-sm font-semibold tabular-nums">{value}</span>
      <span className="text-xs text-muted-foreground">{label}</span>
      {extra}
    </div>
  )
}

/* ---- Pieces every variant can show ---- */

export function KindBreakdown({ data }: { data: Activity }) {
  const max = Math.max(1, ...data.byKind.map((row) => row.count))
  return (
    <section aria-labelledby="kinds" className="flex flex-col gap-2.5">
      <h3 id="kinds" className="px-0.5 text-sm font-medium">
        Por tipo
      </h3>
      <ul className="divide-y rounded-xl border bg-card">
        {data.byKind.map((row) => (
          <li
            key={row.kind}
            className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-4 px-4 py-3 sm:px-5"
          >
            <span className="truncate text-sm">{row.kind}</span>
            <span className="h-1.5 overflow-hidden rounded-full bg-muted">
              <span
                className="block h-full origin-left rounded-full bg-foreground/80 transition-transform duration-300 ease-[var(--ease-out-strong)] motion-reduce:transition-none"
                style={{ transform: `scaleX(${row.count / max})` }}
              />
            </span>
            <span className="min-w-14 text-right font-mono text-xs text-muted-foreground tabular-nums">
              {formatCompact(row.count)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function EmptyActivity({ period }: { period: PeriodKey }) {
  return (
    <output className="flex min-h-56 flex-col items-center justify-center gap-1 rounded-xl border border-dashed px-5 py-10 text-center">
      <span className="text-sm font-medium">Nenhuma interação</span>
      <span className="text-sm text-pretty text-muted-foreground">
        Nada aconteceu nos espaços em {PERIODS[period].name.toLowerCase()}.
      </span>
    </output>
  )
}

export function ChartSkeleton({ className }: { className?: string }) {
  return (
    <div
      aria-busy
      aria-label="Carregando"
      className={cn("h-56 animate-pulse rounded-xl bg-muted/60", className)}
    />
  )
}

export type VariantProps = {
  feed: Feed
  period: PeriodKey
  onPeriod: (value: PeriodKey) => void
  live: "live" | "reconnecting"
  showKinds: boolean
}
