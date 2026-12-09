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
 * "Colunas": three figures in one card, then one column per hour/day. The
 * column in progress is drawn lighter (it is still filling up) and grows in
 * place on every live frame.
 */
export function BarsVariant({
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
        <>
          <ChartSkeleton className="h-[86px]" />
          <ChartSkeleton className="h-64" />
        </>
      ) : (
        <div
          aria-busy={stale || undefined}
          className={cn(
            "flex flex-col gap-6 transition-opacity duration-150",
            stale && "opacity-60"
          )}
        >
          <Figures data={data} period={period} />
          {data.total === 0 ? (
            <EmptyActivity period={period} />
          ) : (
            <Columns data={data} period={period} />
          )}
          {showKinds && data.total > 0 ? <KindBreakdown data={data} /> : null}
        </div>
      )}
    </div>
  )
}

function Figures({ data, period }: { data: Activity; period: PeriodKey }) {
  const items = [
    {
      label: "Interações",
      value: formatCompact(data.total),
      title: formatNumber(data.total),
      delta: (
        <Delta
          value={deltaOf(data.total, data.previousTotal)}
          period={period}
        />
      ),
    },
    {
      label: "Espaços ativos",
      value: formatCompact(data.spaces),
      title: formatNumber(data.spaces),
    },
    {
      label: "Pessoas ativas",
      value: formatCompact(data.people),
      title: formatNumber(data.people),
    },
  ]
  return (
    <dl className="grid grid-cols-3 divide-x rounded-xl border bg-card">
      {items.map((item) => (
        <div
          key={item.label}
          className="flex min-w-0 flex-col gap-1 px-4 py-3.5 sm:px-5 sm:py-4"
        >
          <dt className="truncate text-xs text-muted-foreground sm:text-[13px]">
            {item.label}
          </dt>
          <dd className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span
              title={item.title}
              className="font-display text-xl font-semibold tracking-tight sm:text-2xl"
            >
              {item.value}
            </span>
            {item.delta}
          </dd>
        </div>
      ))}
    </dl>
  )
}

const PLOT_HEIGHT = 200
const AXIS_WIDTH = 40

function Columns({ data, period }: { data: Activity; period: PeriodKey }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const { buckets } = data
  const count = buckets.length
  const plotWidth = Math.max(0, width - AXIS_WIDTH)
  const scrub = useScrub(count, plotWidth)
  const { top, ticks } = niceTicks(Math.max(...buckets.map((b) => b.count)))
  const slot = plotWidth / count
  // ≤24px per column; the rest of the slot is air (2px at least).
  const bar = Math.max(1, Math.min(24, slot - Math.max(2, slot * 0.28)))
  const active = scrub.index
  const every = Math.ceil(count / Math.max(2, Math.floor(plotWidth / 72)))

  return (
    <figure className="m-0 flex flex-col gap-3 rounded-xl border bg-card px-4 pt-4 pb-3 sm:px-5">
      <figcaption className="sr-only">
        Interações por{" "}
        {PERIODS[period].bucketMs >= 86_400_000 ? "dia" : "intervalo"},{" "}
        {PERIODS[period].name.toLowerCase()}
      </figcaption>
      <div ref={ref} className="relative" style={{ height: PLOT_HEIGHT + 22 }}>
        {/* Grid and ticks */}
        {ticks.map((tick) => (
          <div
            key={tick}
            className="pointer-events-none absolute right-0 left-0 flex items-center gap-2"
            style={{ top: PLOT_HEIGHT - (tick / top) * PLOT_HEIGHT - 0.5 }}
          >
            <span className="w-8 -translate-y-px text-right font-mono text-[10px] text-muted-foreground tabular-nums">
              {tick === 0 ? "" : formatCompact(tick)}
            </span>
            <span className="h-px flex-1 bg-border/70" />
          </div>
        ))}

        <div
          role="img"
          tabIndex={0}
          aria-label={`${interactionsLabel(data.total)}. Use as setas para percorrer.`}
          className="absolute top-0 bottom-[22px] touch-pan-y rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          style={{ left: AXIS_WIDTH, width: plotWidth }}
          {...scrub.handlers}
        >
          {buckets.map((bucket, i) => {
            const last = i === count - 1
            const h = (bucket.count / top) * PLOT_HEIGHT
            // A full-height column slid down inside a clipping slot: the
            // 4px top keeps its radius at any height, and a live frame
            // only moves a transform.
            return (
              <span
                key={bucket.start}
                aria-hidden
                className={cn(
                  "absolute bottom-0 overflow-hidden transition-opacity duration-150",
                  active !== null && active !== i && "opacity-35"
                )}
                style={{
                  left: i * slot + (slot - bar) / 2,
                  width: bar,
                  height: PLOT_HEIGHT,
                }}
              >
                <span
                  className={cn(
                    "block size-full rounded-t-[4px] transition-transform duration-300 ease-[var(--ease-out-strong)] motion-reduce:transition-none",
                    last ? "proto-hatch bg-foreground/30" : "bg-foreground/85"
                  )}
                  style={{
                    transform: `translateY(${PLOT_HEIGHT - Math.max(h, bucket.count > 0 ? 2 : 0)}px)`,
                  }}
                />
              </span>
            )
          })}
        </div>

        {/* X ticks */}
        <div
          className="pointer-events-none absolute right-0 bottom-0 h-4"
          style={{ left: AXIS_WIDTH }}
        >
          {buckets.map((bucket, i) =>
            i % every === 0 ? (
              <span
                key={bucket.start}
                className="absolute -translate-x-1/2 font-mono text-[10px] whitespace-nowrap text-muted-foreground"
                style={{ left: i * slot + slot / 2 }}
              >
                {tickLabel(bucket.start, period)}
              </span>
            ) : null
          )}
        </div>

        {active !== null ? (
          <div
            className="pointer-events-none absolute -top-14 right-0"
            style={{ left: AXIS_WIDTH }}
          >
            <ChartTooltip
              x={active * slot + slot / 2}
              width={plotWidth}
              value={interactionsLabel(buckets[active].count)}
              label={
                active === count - 1
                  ? `${bucketLabel(buckets[active].start, period)} · agora`
                  : bucketLabel(buckets[active].start, period)
              }
            />
          </div>
        ) : null}
      </div>
    </figure>
  )
}
