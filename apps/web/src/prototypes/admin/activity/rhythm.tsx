/* oxlint-disable -- throwaway prototype: removed once a variant is chosen */
import { useState } from "react"

import { cn } from "@workspace/ui/lib/utils"

import { PERIODS, type Activity, type PeriodKey } from "../data"
import {
  ChartSkeleton,
  ChartTooltip,
  Delta,
  deltaOf,
  EmptyActivity,
  formatCompact,
  formatNumber,
  interactionsLabel,
  KindBreakdown,
  Toolbar,
  useWidth,
  type VariantProps,
} from "./shared"

const DAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"]
/** Monday first; the data is Sunday first. */
const ORDER = [1, 2, 3, 4, 5, 6, 0]

/**
 * "Ritmo": the three figures on one line, a thin strip of the period, and
 * the week folded into a 7 × 24 grid — when people use the app, not only
 * how much. Ink in five steps; the grid never needs a colour.
 */
export function RhythmVariant({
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
        <ChartSkeleton className="h-[380px]" />
      ) : (
        <div
          aria-busy={stale || undefined}
          className={cn(
            "flex flex-col gap-6 transition-opacity duration-150",
            stale && "opacity-60"
          )}
        >
          <section className="flex flex-col gap-5 rounded-xl border bg-card px-4 py-5 sm:px-6">
            <Summary data={data} period={period} />
            {data.total === 0 ? (
              <EmptyActivity period={period} />
            ) : (
              <>
                <Strip data={data} />
                <Heatmap data={data} period={period} />
              </>
            )}
          </section>
          {showKinds && data.total > 0 ? <KindBreakdown data={data} /> : null}
        </div>
      )}
    </div>
  )
}

function Summary({ data, period }: { data: Activity; period: PeriodKey }) {
  return (
    <p className="flex flex-wrap items-baseline gap-x-5 gap-y-2 text-sm text-muted-foreground">
      <span className="flex items-baseline gap-2">
        <strong
          title={formatNumber(data.total)}
          className="font-display text-3xl font-semibold tracking-tight text-foreground"
        >
          {formatCompact(data.total)}
        </strong>
        interações
        <Delta
          value={deltaOf(data.total, data.previousTotal)}
          period={period}
        />
      </span>
      <span>
        <strong className="font-medium text-foreground">
          {formatCompact(data.spaces)}
        </strong>{" "}
        espaços ·{" "}
        <strong className="font-medium text-foreground">
          {formatCompact(data.people)}
        </strong>{" "}
        pessoas
      </span>
    </p>
  )
}

/** The period as a 40px strip of columns, no axis: the shape only. */
function Strip({ data }: { data: Activity }) {
  const max = Math.max(1, ...data.buckets.map((b) => b.count))
  return (
    <div aria-hidden className="flex h-10 items-end gap-[2px]">
      {data.buckets.map((b, i) => (
        <span
          key={b.start}
          className={cn(
            "min-w-px flex-1 rounded-t-[2px] transition-[height] duration-300 ease-[var(--ease-out-strong)] motion-reduce:transition-none",
            i === data.buckets.length - 1
              ? "bg-foreground/30"
              : "bg-foreground/70"
          )}
          style={{ height: `${Math.max(2, (b.count / max) * 40)}px` }}
        />
      ))}
    </div>
  )
}

const STEPS = [
  "bg-muted",
  "bg-foreground/15",
  "bg-foreground/30",
  "bg-foreground/55",
  "bg-foreground/85",
]

function Heatmap({ data, period }: { data: Activity; period: PeriodKey }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<{ day: number; hour: number } | null>(null)
  const max = Math.max(1, ...data.rhythm.flat())
  const step = (v: number) =>
    v === 0 ? 0 : Math.min(4, 1 + Math.floor((v / max) * 3.999))
  const labelW = 32
  const cell = Math.max(6, (width - labelW) / 24)

  return (
    <figure className="m-0 flex flex-col gap-2">
      <figcaption className="flex items-center justify-between gap-4 text-xs text-muted-foreground">
        <span>
          Por dia da semana e hora · {PERIODS[period].name.toLowerCase()}
        </span>
        <span className="flex items-center gap-1 max-sm:hidden" aria-hidden>
          Menos
          {STEPS.map((s) => (
            <span key={s} className={cn("size-2.5 rounded-[2px]", s)} />
          ))}
          Mais
        </span>
      </figcaption>
      <div ref={ref} className="relative" onPointerLeave={() => setHover(null)}>
        <div
          className="grid gap-[2px]"
          style={{
            gridTemplateColumns: `${labelW - 2}px repeat(24, minmax(0, 1fr))`,
          }}
        >
          {ORDER.map((day, row) => (
            <div key={day} className="contents">
              <span className="self-center text-[10px] text-muted-foreground">
                {DAYS[row]}
              </span>
              {data.rhythm[day].map((v, hour) => (
                <span
                  key={hour}
                  aria-hidden
                  onPointerEnter={() => setHover({ day: row, hour })}
                  onPointerDown={() => setHover({ day: row, hour })}
                  className={cn(
                    "aspect-square rounded-[3px] transition-[background-color,box-shadow] duration-150",
                    STEPS[step(v)],
                    hover?.day === row &&
                      hover.hour === hour &&
                      "ring-2 ring-foreground ring-offset-1 ring-offset-card"
                  )}
                />
              ))}
            </div>
          ))}
          <span />
          {Array.from({ length: 24 }, (_, h) => (
            <span
              key={h}
              className="text-center font-mono text-[9px] text-muted-foreground"
            >
              {h % 6 === 0 ? `${h}h` : ""}
            </span>
          ))}
        </div>
        {hover ? (
          <div
            className="pointer-events-none absolute inset-x-0"
            style={{ top: hover.day * (cell + 2) - 58 }}
          >
            <ChartTooltip
              x={labelW + hover.hour * (cell + 2) + cell / 2}
              width={width}
              value={interactionsLabel(
                data.rhythm[ORDER[hover.day]][hover.hour]
              )}
              label={`${DAYS[hover.day]} · ${hover.hour}h–${hover.hour + 1}h`}
            />
          </div>
        ) : null}
      </div>
    </figure>
  )
}
