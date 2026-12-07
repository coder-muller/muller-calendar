import { useId, useRef } from "react"
import { IconCheck, IconRepeat } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import { Input } from "@workspace/ui/components/input"
import { Spinner } from "@workspace/ui/components/spinner"
import { cn } from "@workspace/ui/lib/utils"

import { DestinationSelect } from "@/components/settings/import/destination-select"
import { eventsLabel, rangeLabel } from "@/components/settings/import/format"
import { formatCount } from "@/lib/format"
import {
  BASE_CHECK,
  isValidName,
  planOf,
  rowName,
} from "@/components/settings/import/plan"
import { SkippedDisclosure } from "@/components/settings/import/skipped-list"
import { CalendarDot } from "@/components/calendar/calendar-dot"
import type { ImportFlow } from "@/components/settings/import/use-import-flow"
import type { ImportRow } from "@/components/settings/import/types"
import { CALENDAR_NAME_MAX } from "api/calendar-shared"

/** One Google calendar of the file: what it holds and where it goes. */
export function ReviewRow({ row, flow }: { row: ImportRow; flow: ImportFlow }) {
  const nameId = useId()
  const plan = planOf(row)
  const skipped = row.destination.kind === "skip"
  const name = rowName(row)
  const itemRef = useRef<HTMLLIElement>(null)
  // Only the plain check of the file decides it cannot be imported at all.
  const baseFailed = row.checks[BASE_CHECK]?.state === "failed"
  // A button that unmounts with its click would drop focus on <body>.
  const retry = () => {
    itemRef.current?.focus({ preventScroll: true })
    void flow.retryCheck(row)
  }

  // Imported in an earlier round: it stays, and it cannot be changed.
  if (row.run.state === "done") {
    return (
      <li className="flex items-center gap-3 border-t px-4 py-4 first:border-t-0 sm:px-5">
        <CalendarDot color={row.color} />
        <h3
          title={name}
          className="min-w-0 flex-1 truncate text-sm font-medium"
        >
          <bdi>{name}</bdi>
        </h3>
        <span className="flex shrink-0 items-center gap-1.5 text-[13px] text-muted-foreground tabular-nums">
          <IconCheck aria-hidden className="size-4 text-foreground" />
          {eventsLabel(row.run.report.created)}
        </span>
      </li>
    )
  }

  if (plan.state === "failed" && baseFailed) {
    return (
      <li
        ref={itemRef}
        tabIndex={-1}
        className="flex flex-col gap-1 border-t px-4 py-4 outline-none first:border-t-0 sm:px-5"
      >
        <div className="flex items-center gap-3">
          <CalendarDot color={row.color} className="opacity-40" />
          <h3
            title={name}
            className="min-w-0 flex-1 truncate text-sm font-medium"
          >
            <bdi>{name}</bdi>
          </h3>
          {row.ics !== null ? (
            <Button
              variant="ghost"
              size="sm"
              className="h-11 shrink-0 sm:h-8"
              onClick={retry}
            >
              Tentar de novo
            </Button>
          ) : null}
        </div>
        <p className="pl-5.5 text-[13px] text-pretty [overflow-wrap:anywhere] text-muted-foreground">
          {plan.message} Este calendário fica de fora.
        </p>
      </li>
    )
  }

  const report = plan.state === "ready" ? plan.report : null
  const range = report ? rangeLabel(report.range) : null
  const invalidName =
    row.destination.kind === "new" && !isValidName(row.newName)

  return (
    <li
      ref={itemRef}
      tabIndex={-1}
      className="flex flex-col gap-2 border-t px-4 py-4 outline-none first:border-t-0 sm:px-5"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
        <div className={cn("min-w-0 flex-1", skipped && "opacity-50")}>
          <div className="flex items-center gap-2.5">
            <CalendarDot color={row.color} />
            <h3 title={name} className="truncate text-sm font-medium">
              <bdi>{name}</bdi>
            </h3>
          </div>
          <p className="mt-0.5 flex min-h-5 items-center gap-1.5 pl-5 text-[13px] text-muted-foreground tabular-nums">
            {plan.state === "failed" ? (
              <span className="flex min-w-0 flex-wrap items-center gap-x-2 text-pretty [overflow-wrap:anywhere] text-destructive">
                {plan.message}
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-11 shrink-0 sm:h-8"
                  onClick={retry}
                >
                  Tentar de novo
                </Button>
              </span>
            ) : plan.state === "ready" ? (
              <>
                <span key="ready" className="animate-quiet-fade">
                  {eventsLabel(plan.create + plan.already)}
                  {range ? `, ${range}` : ""}
                </span>
                {plan.stale ? (
                  <Spinner
                    aria-label="Conferindo"
                    className="size-3 shrink-0"
                  />
                ) : null}
              </>
            ) : (
              <>
                <Spinner aria-label="Conferindo" className="size-3" />
                Conferindo…
              </>
            )}
          </p>
        </div>
        <DestinationSelect
          row={row}
          calendars={flow.writable}
          canShare={flow.canShare}
          onChange={(destination) => flow.setDestination(row, destination)}
          className="sm:w-56"
        />
      </div>

      {row.destination.kind === "new" ? (
        <div className="flex animate-quiet-fade flex-col gap-1 pl-5">
          <label htmlFor={nameId} className="sr-only">
            Nome do novo calendário
          </label>
          <Input
            id={nameId}
            value={row.newName}
            maxLength={CALENDAR_NAME_MAX}
            autoComplete="off"
            placeholder="Nome do novo calendário"
            aria-invalid={invalidName}
            aria-describedby={invalidName ? `${nameId}-error` : undefined}
            onChange={(event) => flow.setName(row.id, event.target.value)}
            className="h-11 rounded-lg px-3 sm:h-10"
          />
          {invalidName ? (
            <p id={`${nameId}-error`} className="text-[13px] text-destructive">
              Dê um nome ao calendário.
            </p>
          ) : null}
        </div>
      ) : null}

      {row.run.state === "failed" ? (
        <p
          role="alert"
          className="pl-5 text-[13px] text-pretty [overflow-wrap:anywhere] text-destructive"
        >
          {row.run.message} Escolha outro destino para este calendário.
        </p>
      ) : null}

      {!skipped && plan.state === "ready" && plan.already > 0 ? (
        <p className="flex animate-quiet-fade items-start gap-1.5 pl-5 text-[13px] text-pretty text-muted-foreground">
          <IconRepeat aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          <span>
            {`${formatCount(plan.already)} ${plan.already === 1 ? "já importado" : "já importados"} antes. `}
            {plan.create === 0
              ? "Não há nada novo aqui."
              : plan.create === 1
                ? "Só o novo entra."
                : `Só os ${formatCount(plan.create)} novos entram.`}
          </span>
        </p>
      ) : null}

      {!skipped && report && report.skippedCount > 0 ? (
        <SkippedDisclosure
          count={report.skippedCount}
          items={report.skipped}
          tense="future"
          className="pl-5"
        />
      ) : null}
    </li>
  )
}
