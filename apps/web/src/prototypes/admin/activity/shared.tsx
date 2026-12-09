/* oxlint-disable -- throwaway prototype: removed once a variant is chosen */
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { IconCalendar, IconChevronDown } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu"
import { cn } from "@workspace/ui/lib/utils"

import { SegmentedControl } from "@/components/calendar/toolbar/segmented-control"

import {
  makeActivity,
  RANGE_GROUPS,
  RANGES,
  rangeWindow,
  type Activity,
  type Bucket,
  type DataSet,
  type RangeKey,
  type Unit,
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
const MONTH = new Intl.DateTimeFormat("pt-BR", { month: "short" })
const MONTH_LONG = new Intl.DateTimeFormat("pt-BR", { month: "long" })

export const formatNumber = (value: number) => NUMBER.format(value)
export const formatCompact = (value: number) =>
  value < 10_000 ? NUMBER.format(value) : COMPACT.format(value)
export const formatShare = (value: number) => PERCENT.format(value)

export function interactionsLabel(count: number) {
  return count === 1 ? "1 interação" : `${formatNumber(count)} interações`
}

/** "ter., 9 de dez. · 14h–15h", the day alone, or "3–9 de mar." for a week. */
export function bucketLabel(bucket: Bucket, unit: Unit) {
  const start = new Date(bucket.start)
  if (unit === "week") {
    const last = new Date(bucket.end - 1)
    return start.getMonth() === last.getMonth()
      ? `${start.getDate()}–${DAY_MONTH.format(last)}`
      : `${DAY_MONTH.format(start)} – ${DAY_MONTH.format(last)}`
  }
  const day = WEEKDAY_DAY.format(start)
  if (unit === "day") return day
  const to = new Date(bucket.end).getHours()
  return `${day} · ${start.getHours()}h–${to === 0 ? 24 : to}h`
}

/** Whether the date axis may put a label on this bucket. */
export function isTickBoundary(bucket: Bucket, range: RangeKey) {
  const d = new Date(bucket.start)
  switch (range) {
    case "today":
    case "24h":
      return d.getHours() % 6 === 0
    case "7d":
      return d.getHours() === 0
    case "30d":
      return d.getDay() === 1
    case "90d":
      return d.getDate() === 1 || d.getDate() === 15
    case "month":
    case "last-month":
      return [1, 8, 15, 22, 29].includes(d.getDate())
    case "year":
      // The week that holds the 1st of a month.
      return (
        d.getDate() === 1 ||
        new Date(bucket.end - 1).getMonth() !== d.getMonth()
      )
  }
}

export function tickLabel(bucket: Bucket, range: RangeKey) {
  const d = new Date(bucket.start)
  if (range === "today" || range === "24h") return `${d.getHours()}h`
  if (range === "year") {
    const month = d.getDate() === 1 ? d : new Date(bucket.end - 1)
    return MONTH.format(month).replace(".", "")
  }
  return DAY_MONTH.format(d)
}

/** The dates a range covers right now, for the menu: "2–9 dez.", "dezembro". */
export function rangeDates(key: RangeKey, now = Date.now()) {
  const win = rangeWindow(key, now)
  const first = new Date(win.starts[0]!)
  const last = new Date(Math.min(win.end, now + 1) - 1)
  switch (key) {
    case "today":
      return DAY_MONTH.format(first)
    case "24h":
      return `desde ${first.getHours()}h de ontem`
    case "month":
    case "last-month":
      return MONTH_LONG.format(first)
    case "year":
      return String(first.getFullYear())
    default:
      return first.getMonth() === last.getMonth()
        ? `${first.getDate()}–${DAY_MONTH.format(last)}`
        : `${DAY_MONTH.format(first)} – ${DAY_MONTH.format(last)}`
  }
}

/** Change against the period before (up to the same point), or null. */
export function deltaOf(current: number, previous: number) {
  if (previous === 0) return null
  return (current - previous) / previous
}

export function Delta({
  value,
  range,
  className,
}: {
  value: number | null
  range: RangeKey
  className?: string
}) {
  if (value === null) return null
  const flat = Math.abs(value) < 0.005
  return (
    <span
      className={cn(
        "text-xs whitespace-nowrap text-muted-foreground",
        className
      )}
      title={`Comparado ${RANGES[range].previous}`}
    >
      <span className="font-medium text-foreground tabular-nums">
        {flat ? "=" : value > 0 ? "↑" : "↓"} {formatShare(Math.abs(value))}
      </span>{" "}
      vs. anterior
    </span>
  )
}

/* ---- The simulated feed: latency on a range change, ticks over "SSE" ---- */

export type Feed = {
  data: Activity | null
  /** A new range is loading; the old chart stays, dimmed. */
  stale: boolean
  /** Increments on every live frame, so a mark can react to it. */
  pulse: number
}

/** Whether the range still holds "now" (Mês passado does not). */
export const isOpenRange = (range: RangeKey) =>
  rangeWindow(range).end > Date.now()

export function useSimulatedFeed(
  set: DataSet,
  range: RangeKey,
  live: boolean
): Feed {
  const [data, setData] = useState<Activity | null>(null)
  const [stale, setStale] = useState(false)
  const [pulse, setPulse] = useState(0)
  const loaded = useRef(false)

  useEffect(() => {
    setStale(true)
    const timer = setTimeout(
      () => {
        setData(makeActivity(set, range))
        setStale(false)
        loaded.current = true
      },
      loaded.current ? 380 : 700
    )
    return () => clearTimeout(timer)
  }, [set, range])

  useEffect(() => {
    if (!live || set === "empty" || !isOpenRange(range)) return undefined
    let timer: ReturnType<typeof setTimeout>
    const tick = () => {
      const k = 1 + Math.floor(Math.random() * (set === "worst" ? 400 : 3))
      setData((current) => {
        if (!current) return current
        const now = Date.now()
        const i = current.buckets.findIndex(
          (b) => b.start <= now && b.end > now
        )
        if (i === -1) return current
        const buckets = current.buckets.slice()
        buckets[i] = { ...buckets[i]!, count: (buckets[i]!.count ?? 0) + k }
        return {
          ...current,
          buckets,
          total: current.total + k,
          byKind: current.byKind.map((row, j) =>
            j === 0 ? { ...row, count: row.count + k } : row
          ),
        }
      })
      setPulse((p) => p + 1)
      timer = setTimeout(tick, 1400 + Math.random() * 2600)
    }
    timer = setTimeout(tick, 1800)
    return () => clearTimeout(timer)
  }, [live, set, range])

  return { data: stale && !loaded.current ? null : data, stale, pulse }
}

/* ---- The period: two ways to pick it ---- */

export type PickerProps = {
  value: RangeKey
  onChange: (value: RangeKey) => void
}

/**
 * The presets as plain rows: the name and the check, nothing else. The
 * exact dates live under the chart's title, not in the menu.
 */
function RangeItems({
  value,
  onChange,
  only,
}: PickerProps & { only?: readonly RangeKey[] }) {
  const groups = RANGE_GROUPS.map((group) =>
    only ? group.filter((key) => only.includes(key)) : group
  ).filter((group) => group.length > 0)
  return (
    <DropdownMenuRadioGroup
      value={value}
      onValueChange={(next) => onChange(next as RangeKey)}
    >
      {groups.map((group, i) => (
        <DropdownMenuGroup key={group[0]}>
          {i > 0 ? <DropdownMenuSeparator /> : null}
          {group.map((key) => (
            <DropdownMenuRadioItem
              key={key}
              value={key}
              className="h-8 pr-8 whitespace-nowrap max-md:h-11"
            >
              {RANGES[key].name}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuGroup>
      ))}
    </DropdownMenuRadioGroup>
  )
}

/** 1 · One quiet button with the period's name; every preset in its menu. */
export function MenuPicker({ value, onChange }: PickerProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            className="h-9 gap-2 pr-2.5 pl-3 font-medium max-sm:h-11 max-sm:w-full max-sm:justify-between"
          />
        }
      >
        <span className="flex items-center gap-2">
          <IconCalendar aria-hidden className="text-muted-foreground" />
          {RANGES[value].name}
        </span>
        <IconChevronDown aria-hidden className="text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-48">
        <RangeItems value={value} onChange={onChange} />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

const SHORTCUTS: RangeKey[] = ["24h", "7d", "30d"]
const OTHERS = RANGE_GROUPS.flat().filter((key) => !SHORTCUTS.includes(key))

/**
 * 2 · The three everyday ranges one click away, and "Mais" as the last
 * segment of the same control. Its menu holds only what is not already on
 * screen; a range picked there joins the control as one more segment (the
 * control's transient segment), so the choice is always visible.
 */
export function ShortcutsPicker({ value, onChange }: PickerProps) {
  const extra = SHORTCUTS.includes(value) ? null : value
  return (
    <div className="flex h-9 min-w-0 items-stretch rounded-lg border bg-muted/60 p-0.5 max-sm:h-11 max-sm:w-full">
      <SegmentedControl
        aria-label="Período"
        value={value}
        onChange={onChange}
        options={[
          ...SHORTCUTS.map((key) => ({
            value: key,
            label: RANGES[key].short,
            name: RANGES[key].name,
          })),
          ...(extra
            ? [
                {
                  value: extra,
                  label: RANGES[extra].short,
                  name: RANGES[extra].name,
                  transient: true,
                },
              ]
            : []),
        ]}
        className="border-0 bg-transparent p-0 max-sm:flex-1"
        itemClassName="px-3 text-[13px]"
      />
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              aria-label="Mais períodos"
              className="flex items-center gap-1 rounded-md px-2.5 text-[13px] font-medium text-muted-foreground transition-[color,background-color] duration-150 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-[popup-open]:bg-card data-[popup-open]:text-foreground data-[popup-open]:shadow-xs"
            />
          }
        >
          Mais
          <IconChevronDown aria-hidden className="size-3.5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <RangeItems value={value} onChange={onChange} only={OTHERS} />
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

/* ---- Live state ---- */

/**
 * "Ao vivo": a still dot that sends out one ring on every frame the stream
 * delivers, so the dot moves only when something actually happened. A closed
 * period (Mês passado) cannot change, so it says so instead.
 */
export function LiveIndicator({
  state,
  pulse,
  open,
}: {
  state: "live" | "reconnecting"
  pulse: number
  open: boolean
}) {
  if (!open) {
    return (
      <span className="inline-flex h-9 items-center text-xs text-muted-foreground">
        Período encerrado
      </span>
    )
  }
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

/* ---- Chart helpers ---- */

/** The element's content width, kept current. */
export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.round(entry!.contentRect.width))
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

/* ---- Pieces under the chart ---- */

/** One row per kind, one under the other, with its share as a thin bar. */
export function KindBreakdown({ data }: { data: Activity }) {
  const total = Math.max(
    1,
    data.byKind.reduce((sum, row) => sum + row.count, 0)
  )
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
            className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-x-6 px-4 py-3 max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:gap-y-2 sm:px-5"
          >
            <span className="truncate text-sm">{row.kind}</span>
            <span className="h-1.5 overflow-hidden rounded-full bg-muted max-sm:order-last max-sm:col-span-2">
              <span
                className="block h-full origin-left rounded-full bg-foreground/80 transition-transform duration-300 ease-[var(--ease-out-strong)] motion-reduce:transition-none"
                style={{ transform: `scaleX(${row.count / max})` }}
              />
            </span>
            <span className="flex items-baseline justify-end gap-3 text-right">
              <span
                className="font-mono text-xs tabular-nums"
                title={formatNumber(row.count)}
              >
                {formatCompact(row.count)}
              </span>
              <span className="w-9 font-mono text-xs text-muted-foreground tabular-nums">
                {formatShare(row.count / total)}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function EmptyActivity({ range }: { range: RangeKey }) {
  return (
    <output className="flex min-h-56 flex-col items-center justify-center gap-1 rounded-xl border border-dashed px-5 py-10 text-center">
      <span className="text-sm font-medium">Nenhuma interação</span>
      <span className="text-sm text-pretty text-muted-foreground">
        Nada aconteceu nos espaços em {RANGES[range].name.toLowerCase()}.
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
