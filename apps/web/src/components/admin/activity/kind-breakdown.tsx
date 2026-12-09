import { useId } from "react"

import type { ActivityReport } from "@/lib/admin/activity"

import { formatCompact, formatNumber, formatShare, KIND_LABELS } from "./format"

/** One row per kind, one under the other, with its share as a thin bar. */
export function KindBreakdown({ kinds }: { kinds: ActivityReport["kinds"] }) {
  const headingId = useId()
  const total = Math.max(
    1,
    kinds.reduce((sum, row) => sum + row.count, 0)
  )
  const max = Math.max(1, ...kinds.map((row) => row.count))
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2.5">
      <h3 id={headingId} className="px-0.5 text-sm font-medium">
        Por tipo
      </h3>
      <ul className="divide-y rounded-xl border bg-card">
        {kinds.map((row) => (
          <li
            key={row.kind}
            className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-x-6 px-4 py-3 max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:gap-y-2 sm:px-5"
          >
            <span className="truncate text-sm">{KIND_LABELS[row.kind]}</span>
            <span
              aria-hidden
              className="h-1.5 overflow-hidden rounded-full bg-muted max-sm:order-last max-sm:col-span-2"
            >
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
