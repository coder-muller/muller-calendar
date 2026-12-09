/* oxlint-disable -- throwaway prototype: removed once a variant is chosen */
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
} from "react"

import { cn } from "@workspace/ui/lib/utils"

import { RANGES, type Activity, type RangeKey } from "../data"
import {
  bucketLabel,
  ChartSkeleton,
  Delta,
  deltaOf,
  EmptyActivity,
  formatCompact,
  formatNumber,
  interactionsLabel,
  isOpenRange,
  isTickBoundary,
  KindBreakdown,
  LiveIndicator,
  niceTicks,
  tickLabel,
  useWidth,
  type Feed,
  type PickerProps,
} from "./shared"

export type ActivityProps = {
  feed: Feed
  range: RangeKey
  onRange: (value: RangeKey) => void
  live: "live" | "reconnecting"
  showKinds: boolean
  Picker: ComponentType<PickerProps>
}

/**
 * The activity tab: the period and the live state on one line, then one
 * card with the headline number and the line chart, then the kinds. While a
 * new period loads the old one stays, dimmed; nothing jumps.
 */
export function ActivityPanel({
  feed,
  range,
  onRange,
  live,
  showKinds,
  Picker,
}: ActivityProps) {
  const { data, stale, pulse } = feed
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Picker value={range} onChange={onRange} />
        <LiveIndicator state={live} pulse={pulse} open={isOpenRange(range)} />
      </div>
      {!data ? (
        <ChartSkeleton className="h-[420px]" />
      ) : (
        <div
          aria-busy={stale || undefined}
          className={cn(
            "flex flex-col gap-6 transition-opacity duration-150",
            stale && "opacity-60"
          )}
        >
          <section className="flex flex-col gap-6 rounded-xl border bg-card px-4 pt-5 pb-4 sm:px-6 sm:pt-6">
            <Headline data={data} />
            {data.total === 0 ? (
              <EmptyActivity range={data.range} />
            ) : (
              <Area data={data} pulse={pulse} />
            )}
          </section>
          {showKinds && data.total > 0 ? <KindBreakdown data={data} /> : null}
        </div>
      )}
    </div>
  )
}

function Headline({ data }: { data: Activity }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
      <div className="flex min-w-0 flex-col gap-2">
        <span className="text-[13px] text-muted-foreground">
          Interações · {RANGES[data.range].name.toLowerCase()}
        </span>
        <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span
            title={formatNumber(data.total)}
            className="font-display text-[44px] leading-none font-semibold tracking-tight sm:text-5xl"
          >
            {formatCompact(data.total)}
          </span>
          <Delta
            value={deltaOf(data.total, data.previousTotal)}
            range={data.range}
            className="text-[13px]"
          />
        </span>
      </div>
      <dl className="flex gap-8">
        {[
          ["Espaços ativos", data.spaces],
          ["Pessoas ativas", data.people],
        ].map(([label, value]) => (
          <div key={label} className="flex flex-col gap-1.5">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd
              className="font-display text-xl leading-none font-semibold tracking-tight"
              title={formatNumber(value as number)}
            >
              {formatCompact(value as number)}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

const H = 240
/** Room on the left for the value ticks, so they never cross the line. */
const GUTTER = 44
const X_AXIS = 28
/** The closest two date labels may sit. */
const MIN_TICK_GAP = 76

function Area({ data, pulse }: { data: Activity; pulse: number }) {
  const gradient = useId()
  const [ref, width] = useWidth<HTMLDivElement>()
  const { buckets, previous } = data
  const count = buckets.length
  const plotW = Math.max(0, width - GUTTER)
  const [active, setActive] = useState<number | null>(null)

  const { top, ticks } = niceTicks(
    Math.max(...buckets.map((b) => b.count ?? 0), ...previous)
  )
  const x = (i: number) =>
    GUTTER + (count === 1 ? plotW / 2 : (i / (count - 1)) * plotW)
  const y = (v: number) => H - (v / top) * (H - 8)

  // The line stops at now; a calendar period keeps its empty rest.
  const seen = buckets.filter((b) => b.count !== null)
  const current = seen.map((b, i) => [x(i), y(b.count!)] as const)
  const before = previous.slice(0, count).map((v, i) => [x(i), y(v)] as const)
  const curve = monotone(current)
  // The bucket that holds now is still filling up: dashed, not a drop.
  const filling = (seen.at(-1)?.end ?? 0) > Date.now()
  const done = curve.segments.slice(0, filling ? -1 : undefined).join("")
  const inProgress = filling ? (curve.segments.at(-1) ?? "") : ""
  const lastPoint = current.at(-1)!
  const prevPoint = current.at(-2) ?? lastPoint
  const lastIndex = seen.length - 1
  const prevCurve = monotone(before)
  const area = `${curve.start}${curve.segments.join("")}L${f(lastPoint[0])},${H}L${f(GUTTER)},${H}Z`

  // Labels on calendar boundaries, thinned until they never crowd.
  const dateTicks: number[] = []
  for (let i = 0; i < count; i++) {
    if (!isTickBoundary(buckets[i]!, data.range)) continue
    const last = dateTicks.at(-1)
    if (last === undefined || x(i) - x(last) >= MIN_TICK_GAP) dateTicks.push(i)
  }

  function pick(clientX: number, el: HTMLElement) {
    const rect = el.getBoundingClientRect()
    const px = clientX - rect.left - GUTTER
    const i = Math.round((px / Math.max(plotW, 1)) * (count - 1))
    setActive(Math.min(lastIndex, Math.max(0, i)))
  }

  return (
    <figure className="m-0 flex flex-col gap-3">
      <figcaption className="sr-only">
        Interações ao longo do período, comparadas ao período anterior
      </figcaption>
      <div ref={ref} className="relative" style={{ height: H + X_AXIS }}>
        {width > 0 ? (
          <svg
            width={width}
            height={H}
            className="absolute top-0 left-0 overflow-visible text-foreground"
            aria-hidden
          >
            <defs>
              <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="currentColor" stopOpacity={0.1} />
                <stop offset="1" stopColor="currentColor" stopOpacity={0} />
              </linearGradient>
            </defs>
            {ticks.map((tick) => (
              <line
                key={tick}
                x1={GUTTER}
                x2={width}
                y1={Math.round(y(tick)) + 0.5}
                y2={Math.round(y(tick)) + 0.5}
                className={tick === 0 ? "stroke-border" : "stroke-border/60"}
              />
            ))}
            <path d={area} fill={`url(#${gradient})`} />
            <path
              d={prevCurve.start + prevCurve.segments.join("")}
              fill="none"
              strokeWidth={1.5}
              strokeLinejoin="round"
              strokeLinecap="round"
              className="stroke-muted-foreground/35"
            />
            <path
              d={curve.start + done}
              fill="none"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              className="stroke-foreground"
            />
            {inProgress ? (
              <path
                d={`M${f(prevPoint[0])},${f(prevPoint[1])}${inProgress}`}
                fill="none"
                strokeWidth={2}
                strokeDasharray="2 4"
                strokeLinecap="round"
                className="stroke-foreground/60"
              />
            ) : null}
            {active !== null ? (
              <g>
                <line
                  x1={x(active)}
                  x2={x(active)}
                  y1={0}
                  y2={H}
                  className="stroke-foreground/20"
                />
                {previous[active] !== undefined ? (
                  <circle
                    cx={x(active)}
                    cy={y(previous[active]!)}
                    r={3.5}
                    strokeWidth={1.5}
                    className="fill-card stroke-muted-foreground/60"
                  />
                ) : null}
                <circle
                  cx={x(active)}
                  cy={y(buckets[active]!.count ?? 0)}
                  r={4.5}
                  strokeWidth={2}
                  className="fill-foreground stroke-card"
                />
              </g>
            ) : null}
            {filling ? (
              <circle
                key={pulse}
                cx={lastPoint[0]}
                cy={lastPoint[1]}
                r={4}
                className="proto-live-dot fill-none stroke-foreground"
              />
            ) : null}
            <circle
              cx={lastPoint[0]}
              cy={lastPoint[1]}
              r={4}
              strokeWidth={2}
              className={cn(
                "fill-foreground stroke-card transition-opacity duration-150",
                active !== null && active !== lastIndex && "opacity-0"
              )}
            />
          </svg>
        ) : null}

        {/* Value ticks, in their own gutter. */}
        {ticks.slice(1).map((tick) => (
          <span
            key={tick}
            className="pointer-events-none absolute left-0 -translate-y-1/2 font-mono text-[10px] text-muted-foreground tabular-nums"
            style={{ top: y(tick), width: GUTTER - 10, textAlign: "right" }}
          >
            {formatCompact(tick)}
          </span>
        ))}

        {/* Date ticks: a short mark on the baseline, the label under it. */}
        <div
          className="pointer-events-none absolute right-0 bottom-0 left-0"
          style={{ height: X_AXIS }}
        >
          {dateTicks.map((i) => (
            <span
              key={buckets[i]!.start}
              className="absolute top-0 flex -translate-x-1/2 flex-col items-center gap-1.5"
              style={{ left: x(i) }}
            >
              <span className="h-1 w-px bg-border" />
              <span className="font-mono text-[10px] whitespace-nowrap text-muted-foreground">
                {tickLabel(buckets[i]!, data.range)}
              </span>
            </span>
          ))}
        </div>

        <div
          role="img"
          tabIndex={0}
          aria-label={`${interactionsLabel(data.total)}. Use as setas para percorrer.`}
          className="absolute top-0 right-0 touch-pan-y rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          style={{ left: GUTTER, height: H }}
          onPointerMove={(e) => pick(e.clientX, e.currentTarget.parentElement!)}
          onPointerDown={(e) => pick(e.clientX, e.currentTarget.parentElement!)}
          onPointerLeave={(e) => {
            if (e.pointerType === "mouse") setActive(null)
          }}
          onPointerUp={(e) => {
            if (e.pointerType !== "mouse") setActive(null)
          }}
          onPointerCancel={() => setActive(null)}
          onBlur={() => setActive(null)}
          onKeyDown={(e) => {
            if (e.key === "Escape") return setActive(null)
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return
            e.preventDefault()
            setActive((i) =>
              Math.min(
                lastIndex,
                Math.max(
                  0,
                  (i ?? lastIndex) + (e.key === "ArrowRight" ? 1 : -1)
                )
              )
            )
          }}
        />

        {active !== null ? (
          <Readout
            x={x(active)}
            width={width}
            when={bucketLabel(buckets[active]!, data.unit)}
            now={filling && active === lastIndex}
            current={buckets[active]!.count ?? 0}
            before={previous[active]}
          />
        ) : null}
      </div>
      <div className="flex gap-5 pl-[44px] text-xs text-muted-foreground max-sm:pl-0">
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-3 rounded-full bg-foreground" aria-hidden />
          Este período
        </span>
        <span className="flex items-center gap-1.5">
          <span
            className="h-0.5 w-3 rounded-full bg-muted-foreground/40"
            aria-hidden
          />
          Período anterior
        </span>
      </div>
    </figure>
  )
}

/**
 * The readout floats above the plot at the crosshair, flipped to the side
 * with room. Values lead; each row keys its series with a short stroke.
 */
function Readout({
  x,
  width,
  when,
  now,
  current,
  before,
}: {
  x: number
  width: number
  when: string
  now: boolean
  current: number
  before: number | undefined
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [own, setOwn] = useState(180)
  useLayoutEffect(() => {
    if (ref.current) setOwn(ref.current.offsetWidth)
  })
  const right = x + 12 + own <= width
  const left = right ? x + 12 : Math.max(0, x - 12 - own)
  return (
    <div
      ref={ref}
      role="presentation"
      className="pointer-events-none absolute top-2 z-10 grid min-w-44 gap-1.5 rounded-lg border bg-popover px-3 py-2 text-popover-foreground shadow-md"
      style={{ transform: `translate3d(${left}px, 0, 0)` }}
    >
      <span className="text-xs whitespace-nowrap text-muted-foreground">
        {when}
        {now ? " · em andamento" : ""}
      </span>
      <span className="flex items-center gap-2 text-sm">
        <span className="h-0.5 w-2.5 rounded-full bg-foreground" aria-hidden />
        <span className="font-semibold tabular-nums">
          {formatNumber(current)}
        </span>
        <span className="text-muted-foreground">este período</span>
      </span>
      {before === undefined ? null : (
        <span className="flex items-center gap-2 text-sm">
          <span
            className="h-0.5 w-2.5 rounded-full bg-muted-foreground/50"
            aria-hidden
          />
          <span className="font-medium tabular-nums">
            {formatNumber(before)}
          </span>
          <span className="text-muted-foreground">anterior</span>
        </span>
      )}
    </div>
  )
}

const f = (v: number) => v.toFixed(1)

/**
 * A monotone cubic through the points (Fritsch–Carlson): smooth, but it
 * never overshoots, so the curve never dips below zero or invents a peak.
 * Returned per segment, so the last one can be drawn differently.
 */
function monotone(points: readonly (readonly [number, number])[]) {
  const n = points.length
  if (n === 0) return { start: "", segments: [] as string[] }
  const start = `M${f(points[0]![0])},${f(points[0]![1])}`
  if (n < 3) {
    return {
      start,
      segments: points.slice(1).map(([px, py]) => `L${f(px)},${f(py)}`),
    }
  }
  const dx: number[] = []
  const slope: number[] = []
  for (let i = 0; i < n - 1; i++) {
    dx.push(points[i + 1]![0] - points[i]![0])
    slope.push((points[i + 1]![1] - points[i]![1]) / dx[i]!)
  }
  const t: number[] = [slope[0]!]
  for (let i = 1; i < n - 1; i++) {
    const a = slope[i - 1]!
    const b = slope[i]!
    t.push(
      a * b <= 0
        ? 0
        : (3 * (dx[i - 1]! + dx[i]!)) /
            ((2 * dx[i]! + dx[i - 1]!) / a + (dx[i]! + 2 * dx[i - 1]!) / b)
    )
  }
  t.push(slope[n - 2]!)
  const segments: string[] = []
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = points[i]!
    const [x1, y1] = points[i + 1]!
    const h = dx[i]! / 3
    segments.push(
      `C${f(x0 + h)},${f(y0 + t[i]! * h)},${f(x1 - h)},${f(y1 - t[i + 1]! * h)},${f(x1)},${f(y1)}`
    )
  }
  return { start, segments }
}
