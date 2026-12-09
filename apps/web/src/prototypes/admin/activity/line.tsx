/* oxlint-disable -- throwaway prototype: removed once a variant is chosen */
import { cn } from "@workspace/ui/lib/utils"

import { PERIODS, type Activity, type PeriodKey } from "../data"
import {
  bucketLabel,
  ChartSkeleton,
  ChartTooltip,
  Delta,
  deltaOf,
  EmptyActivity,
  formatCompact,
  formatNumber,
  interactionsLabel,
  KindBreakdown,
  niceTicks,
  tickLabel,
  Toolbar,
  useScrub,
  useWidth,
  type VariantProps,
} from "./shared"

/**
 * "Linha": one headline number, the two smaller ones beside it, and an area
 * for this period over a quiet grey line for the one before. The end dot
 * sends out a ring with each live frame.
 */
export function LineVariant({
  feed,
  period,
  onPeriod,
  live,
  showKinds,
}: VariantProps) {
  const { data, stale, pulse } = feed
  return (
    <div className="flex flex-col gap-6">
      <Toolbar period={period} onPeriod={onPeriod} live={live} pulse={pulse} />
      {!data ? (
        <ChartSkeleton className="h-[340px]" />
      ) : (
        <div
          aria-busy={stale || undefined}
          className={cn(
            "flex flex-col gap-6 transition-opacity duration-150",
            stale && "opacity-60"
          )}
        >
          <section className="flex flex-col gap-5 rounded-xl border bg-card px-4 pt-5 pb-3 sm:px-6 sm:pt-6">
            <Headline data={data} period={period} />
            {data.total === 0 ? (
              <EmptyActivity period={period} />
            ) : (
              <Area data={data} period={period} pulse={pulse} />
            )}
          </section>
          {showKinds && data.total > 0 ? <KindBreakdown data={data} /> : null}
        </div>
      )}
    </div>
  )
}

function Headline({ data, period }: { data: Activity; period: PeriodKey }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-[13px] text-muted-foreground">
          Interações · {PERIODS[period].name.toLowerCase()}
        </span>
        <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span
            title={formatNumber(data.total)}
            className="font-display text-5xl leading-none font-semibold tracking-tight"
          >
            {formatCompact(data.total)}
          </span>
          <Delta
            value={deltaOf(data.total, data.previousTotal)}
            period={period}
            className="text-[13px]"
          />
        </span>
      </div>
      <dl className="flex gap-6 text-sm">
        <div className="flex flex-col gap-0.5">
          <dt className="text-xs text-muted-foreground">Espaços ativos</dt>
          <dd className="font-medium" title={formatNumber(data.spaces)}>
            {formatCompact(data.spaces)}
          </dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-xs text-muted-foreground">Pessoas ativas</dt>
          <dd className="font-medium" title={formatNumber(data.people)}>
            {formatCompact(data.people)}
          </dd>
        </div>
      </dl>
    </div>
  )
}

const H = 180

function Area({
  data,
  period,
  pulse,
}: {
  data: Activity
  period: PeriodKey
  pulse: number
}) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const { buckets, previous } = data
  const count = buckets.length
  const scrub = useScrub(count, width)
  const { top, ticks } = niceTicks(
    Math.max(...buckets.map((b) => b.count), ...previous)
  )
  const x = (i: number) =>
    count === 1 ? width / 2 : (i / (count - 1)) * (width - 8) + 4
  const y = (v: number) => H - (v / top) * H
  const path = (values: number[]) =>
    monotone(values.map((v, i) => [x(i), y(v)] as const))
  const current = path(buckets.map((b) => b.count))
  const area = `${current}L${x(count - 1).toFixed(1)},${H}L${x(0).toFixed(1)},${H}Z`
  const active = scrub.index
  const lastV = buckets.at(-1)!.count
  const every = Math.ceil(count / Math.max(2, Math.floor(width / 80)))

  return (
    <figure className="m-0 flex flex-col gap-2">
      <figcaption className="sr-only">
        Interações ao longo do período, comparadas ao período anterior
      </figcaption>
      <div ref={ref} className="relative" style={{ height: H + 22 }}>
        {width > 0 ? (
          <svg
            width={width}
            height={H}
            className="absolute top-0 left-0 overflow-visible"
            aria-hidden
          >
            {ticks.map((tick) => (
              <line
                key={tick}
                x1={0}
                x2={width}
                y1={y(tick) + 0.5}
                y2={y(tick) + 0.5}
                className="stroke-border/70"
              />
            ))}
            <path
              d={path(previous)}
              fill="none"
              strokeWidth={1.5}
              strokeLinejoin="round"
              strokeLinecap="round"
              className="stroke-muted-foreground/35"
            />
            <path d={area} className="fill-foreground/[0.06]" />
            <path
              d={current}
              fill="none"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              className="stroke-foreground"
            />
            {active !== null ? (
              <>
                <line
                  x1={x(active)}
                  x2={x(active)}
                  y1={0}
                  y2={H}
                  className="stroke-foreground/25"
                />
                <circle
                  cx={x(active)}
                  cy={y(buckets[active].count)}
                  r={4}
                  strokeWidth={2}
                  className="fill-foreground stroke-card"
                />
              </>
            ) : (
              <g>
                <circle
                  key={pulse}
                  cx={x(count - 1)}
                  cy={y(lastV)}
                  r={4}
                  className="proto-live-dot fill-none stroke-foreground"
                />
                <circle
                  cx={x(count - 1)}
                  cy={y(lastV)}
                  r={4}
                  strokeWidth={2}
                  className="fill-foreground stroke-card"
                />
              </g>
            )}
          </svg>
        ) : null}
        {ticks.slice(1).map((tick) => (
          <span
            key={tick}
            className="pointer-events-none absolute left-0 -translate-y-full pb-0.5 font-mono text-[10px] text-muted-foreground tabular-nums"
            style={{ top: y(tick) }}
          >
            {formatCompact(tick)}
          </span>
        ))}
        <div
          role="img"
          tabIndex={0}
          aria-label={`${interactionsLabel(data.total)}. Use as setas para percorrer.`}
          className="absolute inset-x-0 top-0 touch-pan-y rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          style={{ height: H }}
          {...scrub.handlers}
        />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-4">
          {buckets.map((b, i) =>
            i % every === 0 ? (
              <span
                key={b.start}
                className="absolute -translate-x-1/2 font-mono text-[10px] whitespace-nowrap text-muted-foreground first:translate-x-0"
                style={{ left: x(i) }}
              >
                {tickLabel(b.start, period)}
              </span>
            ) : null
          )}
        </div>
        {active !== null ? (
          <div className="pointer-events-none absolute inset-x-0 -top-16">
            <ChartTooltip
              x={x(active)}
              width={width}
              value={interactionsLabel(buckets[active].count)}
              label={bucketLabel(buckets[active].start, period)}
              extra={
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span
                    className="h-0.5 w-2.5 rounded-full bg-muted-foreground/50"
                    aria-hidden
                  />
                  {formatNumber(previous[active])} no período anterior
                </span>
              }
            />
          </div>
        ) : null}
      </div>
      <div className="flex gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-3 rounded-full bg-foreground" aria-hidden />
          Este período
        </span>
        <span className="flex items-center gap-1.5">
          <span
            className="h-0.5 w-3 rounded-full bg-muted-foreground/40"
            aria-hidden
          />
          Anterior
        </span>
      </div>
    </figure>
  )
}

/**
 * A monotone cubic through the points (Fritsch–Carlson): smooth, but it
 * never overshoots, so a curve never dips below zero or invents a peak.
 */
function monotone(points: readonly (readonly [number, number])[]) {
  const n = points.length
  if (n === 0) return ""
  const f = (v: number) => v.toFixed(1)
  if (n < 3)
    return points
      .map(([px, py], i) => `${i ? "L" : "M"}${f(px)},${f(py)}`)
      .join("")
  const dx: number[] = []
  const slope: number[] = []
  for (let i = 0; i < n - 1; i++) {
    dx.push(points[i + 1][0] - points[i][0])
    slope.push((points[i + 1][1] - points[i][1]) / dx[i])
  }
  const t: number[] = [slope[0]]
  for (let i = 1; i < n - 1; i++) {
    const a = slope[i - 1]
    const b = slope[i]
    t.push(
      a * b <= 0
        ? 0
        : (3 * (dx[i - 1] + dx[i])) /
            ((2 * dx[i] + dx[i - 1]) / a + (dx[i] + 2 * dx[i - 1]) / b)
    )
  }
  t.push(slope[n - 2])
  let d = `M${f(points[0][0])},${f(points[0][1])}`
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = points[i]
    const [x1, y1] = points[i + 1]
    const h = dx[i] / 3
    d += `C${f(x0 + h)},${f(y0 + t[i] * h)},${f(x1 - h)},${f(y1 - t[i + 1] * h)},${f(x1)},${f(y1)}`
  }
  return d
}
