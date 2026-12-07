import { IconAlertCircle, IconCheck } from "@tabler/icons-react"

import { Spinner } from "@workspace/ui/components/spinner"

import { eventsLabel } from "@/components/settings/import/format"
import { rowName } from "@/components/settings/import/plan"
import { CalendarDot } from "@/components/calendar/calendar-dot"
import { ProgressBar } from "@/components/settings/import/small-parts"
import type { ImportRow, Run } from "@/components/settings/import/types"

/** Each state fades in over the last (opacity only; it happens once per row). */
function RunStatus({ run }: { run: Run }) {
  return (
    // A fixed slot: the state changes, the name beside it keeps its width.
    <span className="flex min-w-28 shrink-0 justify-end">
      <RunStatusText run={run} />
    </span>
  )
}

function RunStatusText({ run }: { run: Run }) {
  if (run.state === "done") {
    return (
      <span
        key="done"
        className="flex animate-quiet-fade items-center gap-1.5 text-[13px] text-muted-foreground"
      >
        <IconCheck aria-hidden className="size-4 text-foreground" />
        <span className="tabular-nums">{eventsLabel(run.report.created)}</span>
      </span>
    )
  }
  if (run.state === "importing") {
    return (
      <span
        key="importing"
        className="flex animate-quiet-fade items-center gap-1.5 text-[13px]"
      >
        <Spinner aria-hidden className="size-3.5" />
        Importando
      </span>
    )
  }
  if (run.state === "failed") {
    return (
      <span
        key="failed"
        className="flex animate-quiet-fade items-center gap-1.5 text-[13px] text-destructive"
      >
        <IconAlertCircle aria-hidden className="size-4" />
        Falhou
      </span>
    )
  }
  return (
    <span key="queued" className="text-[13px] text-muted-foreground">
      Na fila
    </span>
  )
}

/** One calendar at a time, in order; the card stays until the last one. */
export function ImportingCard({ rows }: { rows: readonly ImportRow[] }) {
  const finished = rows.filter(
    (row) => row.run.state === "done" || row.run.state === "failed"
  ).length
  const current = Math.min(rows.length, finished + 1)

  return (
    <>
      <h2 data-focus-target tabIndex={-1} className="sr-only">
        Importando
      </h2>
      <ul>
        {rows.map((row) => (
          <li
            key={row.id}
            className="flex items-center gap-3 border-t px-4 py-4 first:border-t-0 sm:px-5"
          >
            <CalendarDot color={row.color} />
            <h3
              title={rowName(row)}
              className="min-w-0 flex-1 truncate text-sm font-medium"
            >
              <bdi>{rowName(row)}</bdi>
            </h3>
            <RunStatus run={row.run} />
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-3 border-t bg-muted/30 px-4 py-3.5 sm:px-5">
        <div className="flex items-center gap-2.5 text-[13px] text-muted-foreground tabular-nums">
          <Spinner aria-hidden className="size-3.5" />
          Importando calendário {current} de {rows.length}. Mantenha esta página
          aberta.
        </div>
        <ProgressBar
          value={finished / Math.max(1, rows.length)}
          label="Calendários importados"
        />
      </div>
    </>
  )
}
