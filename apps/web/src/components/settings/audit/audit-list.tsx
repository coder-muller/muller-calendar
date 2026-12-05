import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import type { WireAuditEntry } from "api/audit-shared"

import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import { AuditRow } from "@/components/settings/audit/audit-row"
import { trackArrivals, type Arrivals } from "@/lib/audit/arrivals"
import { groupAuditByDay } from "@/lib/audit/copy"

const NO_ARRIVALS: ReadonlySet<string> = new Set()

/** Start loading the next page this far before the end of the list. */
const LOOKAHEAD = "0px 0px 480px 0px"

/**
 * Calls `onNear` when the sentinel comes within a screen or so of the
 * viewport. The observer is rebuilt each time `enabled` flips, so a page
 * that lands with the sentinel still in view asks for the next one.
 */
function useNearEnd(enabled: boolean, onNear: () => void) {
  const sentinel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const node = sentinel.current
    if (!enabled || !node) return undefined

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) onNear()
      },
      { rootMargin: LOOKAHEAD }
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [enabled, onNear])

  return sentinel
}

/**
 * The log, grouped by day under quiet headings that stick below the app
 * header. Rows open independently. While a new filter loads the old list
 * stays and dims (the page says so with `dimmed`); a refetch that brings
 * newer rows lets them grow in at the top. Older pages come from a
 * "Carregar mais" button, which also happens by itself near the end.
 */
export function AuditList({
  entries,
  filterKey,
  ready,
  dimmed,
  viewerId,
  now,
  hasNextPage,
  fetchingMore,
  loadMoreFailed,
  onLoadMore,
}: {
  entries: readonly WireAuditEntry[]
  /** Identifies the filters the entries answer to. */
  filterKey: string
  /** The entries are the answer to `filterKey`, not a list kept from before. */
  ready: boolean
  dimmed: boolean
  viewerId: string | null
  now: Date
  hasNextPage: boolean
  fetchingMore: boolean
  loadMoreFailed: boolean
  onLoadMore: () => void
}) {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set())
  const [arrivals, setArrivals] = useState<Arrivals | null>(null)

  if (ready) {
    const next = trackArrivals(
      arrivals,
      filterKey,
      entries.map((entry) => entry.id)
    )
    if (next !== arrivals) setArrivals(next)
  }
  const fresh = arrivals?.key === filterKey ? arrivals.fresh : NO_ARRIVALS

  const days = useMemo(() => groupAuditByDay(entries, now), [entries, now])

  const toggle = useCallback((id: string) => {
    setOpen((current) => {
      const next = new Set(current)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }, [])

  const sentinel = useNearEnd(
    hasNextPage && ready && !fetchingMore && !loadMoreFailed,
    onLoadMore
  )

  return (
    <div className="flex flex-col gap-4">
      <div
        aria-busy={dimmed}
        className={cn(
          "flex flex-col gap-4 transition-opacity duration-150 ease-out-strong",
          dimmed && "opacity-55"
        )}
      >
        {days.map((day) => {
          const headingId = `audit-day-${day.key}`
          return (
            <section key={day.key} aria-labelledby={headingId}>
              <h2
                id={headingId}
                className="sticky top-[calc(env(safe-area-inset-top)+3.5rem)] z-10 bg-background px-1 py-2 text-xs leading-4 font-medium text-muted-foreground"
              >
                {day.label}
              </h2>
              <ul className="m-0 list-none overflow-hidden rounded-xl border bg-card p-0 text-card-foreground">
                {day.entries.map((entry) => (
                  <AuditRow
                    key={entry.id}
                    entry={entry}
                    viewerId={viewerId}
                    now={now}
                    open={open.has(entry.id)}
                    fresh={fresh.has(entry.id)}
                    onToggle={() => toggle(entry.id)}
                  />
                ))}
              </ul>
            </section>
          )
        })}
      </div>

      {hasNextPage ? (
        <div className="flex flex-col items-center gap-2">
          <div ref={sentinel} aria-hidden className="h-px w-full" />
          <Button
            type="button"
            variant="outline"
            disabled={fetchingMore}
            onClick={onLoadMore}
            className="h-11 min-w-36 rounded-lg px-4 sm:h-9"
          >
            {loadMoreFailed
              ? "Tentar de novo"
              : fetchingMore
                ? "Carregando…"
                : "Carregar mais"}
          </Button>
          {/* Below the button: the error arrives without moving it. */}
          {loadMoreFailed ? (
            <p role="alert" className="text-sm text-muted-foreground">
              Não foi possível carregar mais registros.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
