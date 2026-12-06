import { useId } from "react"
import { IconRepeat } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import { Input } from "@workspace/ui/components/input"
import { Spinner } from "@workspace/ui/components/spinner"
import { cn } from "@workspace/ui/lib/utils"

import { DestinationSelect } from "@/components/settings/import/destination-select"
import {
  eventsLabel,
  formatCount,
  rangeLabel,
} from "@/components/settings/import/format"
import { isValidName, planOf, rowName } from "@/components/settings/import/plan"
import { SkippedDisclosure } from "@/components/settings/import/skipped-list"
import { ColorDot } from "@/components/settings/import/small-parts"
import type { ImportFlow } from "@/components/settings/import/use-import-flow"
import type { ImportRow } from "@/components/settings/import/types"
import { CALENDAR_NAME_MAX } from "api/calendar-shared"

/** One Google calendar of the file: what it holds and where it goes. */
export function ReviewRow({ row, flow }: { row: ImportRow; flow: ImportFlow }) {
  const nameId = useId()
  const plan = planOf(row)
  const skipped = row.destination.kind === "skip"
  const name = rowName(row)

  if (plan.state === "failed") {
    return (
      <li className="flex flex-col gap-1 border-t px-4 py-4 first:border-t-0 sm:px-5">
        <div className="flex items-center gap-3">
          <ColorDot color={row.color} className="opacity-40" />
          <h3 className="min-w-0 flex-1 truncate text-sm font-medium">
            {name}
          </h3>
          {row.ics !== null ? (
            <Button
              variant="ghost"
              size="sm"
              className="h-10 sm:h-8"
              onClick={() => void flow.retryCheck(row)}
            >
              Tentar de novo
            </Button>
          ) : null}
        </div>
        <p className="pl-5.5 text-[13px] text-pretty text-muted-foreground">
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
    <li className="flex flex-col gap-2 border-t px-4 py-4 first:border-t-0 sm:px-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
        <div className={cn("min-w-0 flex-1", skipped && "opacity-50")}>
          <div className="flex items-center gap-2.5">
            <ColorDot color={row.color} />
            <h3 className="truncate text-sm font-medium">{name}</h3>
          </div>
          <p className="mt-0.5 flex items-center gap-1.5 pl-5 text-[13px] text-muted-foreground tabular-nums">
            {plan.state === "ready" ? (
              <>
                {eventsLabel(plan.create + plan.already)}
                {range ? `, ${range}` : ""}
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
        <div className="flex flex-col gap-1 pl-5">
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
            className="h-10 rounded-lg px-3"
          />
          {invalidName ? (
            <p id={`${nameId}-error`} className="text-[13px] text-destructive">
              Dê um nome ao calendário.
            </p>
          ) : null}
        </div>
      ) : null}

      {!skipped && plan.state === "ready" && plan.already > 0 ? (
        <p className="flex items-start gap-1.5 pl-5 text-[13px] text-pretty text-muted-foreground">
          <IconRepeat aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          <span>
            {plan.create === 0
              ? `${formatCount(plan.already)} já importados antes. Não há nada novo aqui.`
              : `${formatCount(plan.already)} já importados antes. Só os ${formatCount(plan.create)} novos entram.`}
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
