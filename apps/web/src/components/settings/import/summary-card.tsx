import { useRef } from "react"
import { useNavigate } from "@tanstack/react-router"

import { Button } from "@workspace/ui/components/button"
import { Spinner } from "@workspace/ui/components/spinner"

import {
  quietNote,
  sumTallies,
  type SkippedItem,
} from "@/components/settings/import/format"
import { formatCount } from "@/lib/format"
import { outcomeOf, rowName } from "@/components/settings/import/plan"
import { SkippedDisclosure } from "@/components/settings/import/skipped-list"
import { CalendarDot } from "@/components/calendar/calendar-dot"
import type { ImportFlow } from "@/components/settings/import/use-import-flow"
import type { ImportRow } from "@/components/settings/import/types"

const todayKey = () =>
  new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date())

/** Where it went, in a few words. */
function destinationSentence(row: ImportRow, flow: ImportFlow): string {
  const outcome = outcomeOf(row)
  if (outcome.kind === "skipped") return "Não importado (escolhido)"
  if (outcome.kind === "unreadable") {
    return outcome.message
      ? `Não importado. ${outcome.message}`
      : "Não importado"
  }
  if (outcome.kind === "nothing-new") return "Nada novo"
  if (outcome.kind === "left-out") return "Não importado"
  const { destination } = row
  if (destination.kind === "existing") {
    const name = flow.writable.find(
      (calendar) => calendar.id === destination.calendarId
    )?.name
    // A calendar made by an earlier try may not be in the list yet.
    const known = name ?? (row.notice ? row.newName.trim() : undefined)
    return `Em ${known ?? "um calendário existente"}`
  }
  if (destination.kind === "new") {
    return `Novo calendário “${row.newName.trim()}”, ${destination.visibility === "private" ? "só eu" : "Espaço"}`
  }
  return "Não importado"
}

/** The result: one big number, where each calendar went, what was left out. */
export function SummaryCard({ flow }: { flow: ImportFlow }) {
  const navigate = useNavigate()
  const { rows } = flow.state

  const done = rows.flatMap((row) =>
    row.run.state === "done" ? [{ row, report: row.run.report }] : []
  )
  const failed = rows.filter((row) => row.run.state === "failed")
  const created = done.reduce((sum, entry) => sum + entry.report.created, 0)
  const already = done.reduce(
    (sum, entry) => sum + entry.report.alreadyImported,
    0
  )
  const skippedCount = done.reduce(
    (sum, entry) => sum + entry.report.skippedCount,
    0
  )
  const skipped: SkippedItem[] = done.flatMap(({ row, report }) =>
    report.skipped.map((item) => ({ ...item, calendar: rowName(row) }))
  )
  const note = quietNote(sumTallies(done.map((entry) => entry.report)))
  const working = rows.some((row) => row.run.state === "importing")
  const headerRef = useRef<HTMLDivElement>(null)

  const viewCalendar = () => {
    // Events that are all in the past would open on an empty week: go to the
    // last one instead.
    const last = done
      .map((entry) => entry.report.range?.last)
      .filter((day): day is string => day !== undefined)
      .toSorted()
      .at(-1)
    void navigate({
      to: "/calendar",
      search: last && last < todayKey() ? { date: last } : {},
    })
  }

  return (
    <>
      <div
        ref={headerRef}
        tabIndex={-1}
        className="px-4 py-8 outline-none sm:px-5 sm:py-10"
      >
        {done.length === 0 && failed.length > 0 ? (
          <h2
            data-focus-target
            tabIndex={-1}
            className="font-display text-3xl tracking-tight text-balance outline-none"
          >
            Não deu para importar
          </h2>
        ) : (
          <>
            <h2 data-focus-target tabIndex={-1} className="sr-only">
              Importação concluída
            </h2>
            <div aria-hidden className="flex flex-wrap items-baseline gap-x-3">
              <span className="font-display text-5xl tracking-tight tabular-nums">
                {formatCount(created)}
              </span>
              <span className="text-base text-muted-foreground">
                {created === 1 ? "evento importado" : "eventos importados"}
              </span>
            </div>
            <p className="sr-only">
              {formatCount(created)}{" "}
              {created === 1 ? "evento importado" : "eventos importados"}
            </p>
          </>
        )}
        {already > 0 ? (
          <p className="mt-2 max-w-prose text-sm text-pretty text-muted-foreground">
            {formatCount(already)} {already === 1 ? "já estava" : "já estavam"}{" "}
            no calendário e {already === 1 ? "ficou" : "ficaram"} como{" "}
            {already === 1 ? "estava" : "estavam"}.
          </p>
        ) : null}
        {note ? (
          <p className="mt-2 max-w-prose text-[13px] text-pretty text-muted-foreground">
            {note}
          </p>
        ) : null}
      </div>

      <ul className="border-t">
        {rows.map((row) => {
          const { run } = row
          return (
            <li
              key={row.id}
              className="flex flex-col gap-1 border-t px-4 py-3.5 first:border-t-0 sm:px-5"
            >
              <div className="flex items-center gap-3">
                <CalendarDot color={row.color} />
                <div className="min-w-0 flex-1">
                  <h3
                    title={rowName(row)}
                    className="truncate text-sm font-medium"
                  >
                    <bdi>{rowName(row)}</bdi>
                  </h3>
                  <p
                    title={destinationSentence(row, flow)}
                    className="truncate text-[13px] text-muted-foreground"
                  >
                    {destinationSentence(row, flow)}
                  </p>
                </div>
                {run.state === "done" ? (
                  <div className="shrink-0 text-right text-[13px] tabular-nums">
                    <p>
                      {formatCount(run.report.created)}{" "}
                      {run.report.created === 1 ? "novo" : "novos"}
                    </p>
                    {run.report.alreadyImported > 0 ? (
                      <p className="text-muted-foreground">
                        {formatCount(run.report.alreadyImported)}{" "}
                        {run.report.alreadyImported === 1
                          ? "já existia"
                          : "já existiam"}
                      </p>
                    ) : null}
                  </div>
                ) : null}
                {run.state === "importing" ? (
                  <Spinner aria-label="Importando" className="size-3.5" />
                ) : null}
                {run.state === "failed" ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-11 shrink-0 sm:h-8"
                    disabled={working}
                    onClick={() => {
                      // The button leaves with the click: focus stays on the card.
                      headerRef.current?.focus({ preventScroll: true })
                      if (run.retryable) void flow.retryImport(row)
                      else flow.reviseRow(row)
                    }}
                  >
                    {run.retryable
                      ? "Tentar de novo"
                      : "Escolher outro destino"}
                  </Button>
                ) : null}
              </div>
              {row.notice && run.state !== "failed" ? (
                <p className="pl-5.5 text-[13px] text-pretty text-muted-foreground">
                  {row.notice}
                </p>
              ) : null}
              {run.state === "failed" ? (
                <p
                  role="alert"
                  className="pl-5.5 text-[13px] text-pretty [overflow-wrap:anywhere] text-destructive"
                >
                  {run.message}
                </p>
              ) : null}
            </li>
          )
        })}
      </ul>

      {skippedCount > 0 ? (
        <div className="border-t px-4 py-1.5 pb-3 sm:px-5">
          <SkippedDisclosure
            count={skippedCount}
            items={skipped}
            tense="past"
            showCalendar={done.length > 1}
          />
        </div>
      ) : null}

      <div className="flex flex-col gap-2 border-t bg-muted/30 px-4 py-3.5 sm:flex-row-reverse sm:justify-start sm:px-5">
        <Button
          size="lg"
          className="h-11 px-4 sm:h-10"
          disabled={done.length === 0}
          onClick={viewCalendar}
        >
          Ver no calendário
        </Button>
        <Button
          size="lg"
          variant="ghost"
          className="h-11 px-4 sm:h-10"
          disabled={working}
          onClick={flow.reset}
        >
          Importar outro arquivo
        </Button>
      </div>
    </>
  )
}
