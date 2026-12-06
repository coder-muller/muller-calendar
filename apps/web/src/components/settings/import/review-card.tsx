import { IconFileZip } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"

import { eventsLabel, formatCount } from "@/components/settings/import/format"
import { ReviewRow } from "@/components/settings/import/review-row"
import { KeyHint } from "@/components/settings/import/small-parts"
import type { ImportFlow } from "@/components/settings/import/use-import-flow"

/** The file read: one row per Google calendar, then the one decision. */
export function ReviewCard({
  flow,
  onPick,
}: {
  flow: ImportFlow
  onPick: () => void
}) {
  const { state, totals } = flow
  const nothing = totals.create === 0
  const label = totals.checking
    ? "Conferindo…"
    : nothing
      ? "Nada novo para importar"
      : `Importar ${eventsLabel(totals.create)}`

  return (
    <>
      <div className="flex items-center gap-3 px-4 py-3.5 sm:px-5">
        <IconFileZip
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground"
        />
        <h2
          data-focus-target
          tabIndex={-1}
          className="min-w-0 flex-1 truncate text-sm font-medium outline-none"
        >
          {state.fileLabel}
        </h2>
      </div>
      <ul className="border-t">
        {state.rows.map((row) => (
          <ReviewRow key={row.id} row={row} flow={flow} />
        ))}
      </ul>
      <div className="flex flex-col gap-3 border-t bg-muted/30 px-4 py-3.5 sm:px-5">
        <p className="text-[13px] text-pretty text-muted-foreground">
          {nothing ? (
            totals.checking ? (
              "Conferindo o que já está nos calendários escolhidos."
            ) : (
              "Não há nada novo nos calendários escolhidos."
            )
          ) : (
            <>
              <span className="font-medium text-foreground tabular-nums">
                {eventsLabel(totals.create)}
              </span>{" "}
              {totals.create === 1 ? "novo" : "novos"} em{" "}
              {formatCount(totals.calendars)}{" "}
              {totals.calendars === 1 ? "calendário" : "calendários"}
              {totals.already > 0
                ? `. ${formatCount(totals.already)} já importados ficam como estão.`
                : "."}
            </>
          )}
        </p>
        <div className="flex flex-col gap-2 sm:flex-row-reverse sm:justify-start">
          <Button
            size="lg"
            className="h-10 px-4"
            disabled={nothing || totals.checking || totals.blocked}
            onClick={flow.startImport}
          >
            {label}
          </Button>
          <Button
            size="lg"
            variant="ghost"
            className="h-10 px-4"
            aria-keyshortcuts="I"
            onClick={onPick}
          >
            Escolher outro arquivo
            <KeyHint>I</KeyHint>
          </Button>
        </div>
      </div>
    </>
  )
}
